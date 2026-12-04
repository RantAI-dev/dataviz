import asyncio
import hashlib
import logging
import shutil
import time

import httpx

import db
from config import LLM, PROFILE, RUN_TIMEOUT, STORAGE, XIAOMI
from llm_judge import judge
from llm_mapper import DOC_TYPES, UNKNOWN_NAME, map_page
from ocr_engine import enhance_page, load_pages
from rule_engine import THRESHOLD, Verification
from scenarios import Source

LOGGER = logging.getLogger(__name__)
STAGES = ("Baca dokumen", "Petakan data", "Verifikasi", "Hasil")


def run_dir(run_id):
    return STORAGE / "runs" / run_id


def initialize(run_id, scenario_id):
    snapshot = {
        "run_id": run_id, "scenario_id": scenario_id, "status": "queued", "origin": "Langsung",
        "profile_version": PROFILE, "created_at": db.now(), "completed_at": None,
        "total_elapsed_ms": 0,
        "case_meta": {"episode_id": "", "facility": "", "patient_name": "", "rm_number": "",
                      "sep_number": "", "period": "", "total_billing_display": "Menunggu hasil",
                      "is_synthetic": scenario_id is not None},
        "stages": [
            {"stage": number, "name": name, "status": "pending",
             "detail": "", "elapsed_ms": None, "subrows": None}
            for number, name in enumerate(STAGES, 1)
        ],
        "verdict": None, "verdict_title": "", "verdict_reason": "", "recommended_action": "",
        "cta_finding_id": None,
        "scores": {"total": 0, "threshold": THRESHOLD, "components": [],
                   "fraud_flag": {"escalated": False, "label": "Menunggu pemeriksaan"},
                   "judge_status": "Bukti tidak cukup"},
        "findings": [], "rules": [], "documents": [],
        "ai_judge": {"status": "Bukti tidak cukup", "summary_id": "", "recommended_next_step": "",
                     "model": LLM.model, "citations": []},
        "audit": {"input_sha256": "", "ocr_engine": "", "llm_model": LLM.model, "rule_profile": PROFILE,
                  "machine_recommendation": "", "can_replay_cache": bool(scenario_id and db.cached(scenario_id)),
                  "error_message": None},
        "reviewer_actions": [],
    }
    db.create(snapshot)
    return snapshot


def ms_since(start):
    return round((time.monotonic() - start) * 1000)


def stage(snapshot, number, state, detail, elapsed_ms=0, subrows=None):
    entry = snapshot["stages"][number - 1]
    entry.update(status=state, detail=detail, elapsed_ms=elapsed_ms, subrows=subrows)
    event = {**entry, "origin": snapshot["origin"]}
    if subrows is None:
        del event["subrows"]
    db.persist(snapshot, "stage_update", event)


def finish(snapshot, start):
    snapshot.update(status="completed", completed_at=db.now(), total_elapsed_ms=ms_since(start))
    snapshot["audit"]["machine_recommendation"] = snapshot["recommended_action"]
    db.persist(snapshot, "run_complete", {"run_id": snapshot["run_id"], "snapshot": snapshot})


def fail(snapshot, start, message):
    snapshot.update(status="error", completed_at=db.now(), total_elapsed_ms=ms_since(start),
                    verdict="TEKNIS BELUM SELESAI", verdict_title="Verifikasi teknis belum selesai",
                    verdict_reason=message,
                    recommended_action="Coba lagi atau putar hasil tersimpan." if snapshot["audit"]["can_replay_cache"]
                    else "Coba lagi untuk menyelesaikan verifikasi.")
    snapshot["audit"]["error_message"] = message
    running = next((item for item in snapshot["stages"] if item["status"] == "running"), None)
    if running:
        stage(snapshot, running["stage"], "error", message, running["elapsed_ms"], running["subrows"])
    db.persist(snapshot, "run_error", {
        "run_id": snapshot["run_id"], "message": message,
        "can_replay": snapshot["audit"]["can_replay_cache"], "snapshot": snapshot,
    })


def prepared_source(item, target):
    if target != item.path:
        shutil.copyfile(item.path, target)
    return Source(target, item.filename, item.doc_id, item.force_pixels, item.original_sha256)


def summarize_document(source, pages, digest):
    methods = sorted({page.method for page in pages})
    return {
        "doc_id": source.doc_id, "doc_type": "UNKNOWN", "display_name": UNKNOWN_NAME,
        "filename": source.filename, "page_count": len(pages), "needs_review": False,
        "status_badge": "Valid", "extraction_method": " · ".join(methods),
        "sha256": digest, "pages": [page.artifact for page in pages], "fields": [],
    }


def final_document(doc, mapped, page_types):
    kinds = []
    for artifact, (doc_type, fields, _) in zip(doc["pages"], mapped):
        page_types[doc["doc_id"], artifact["page_num"]] = doc_type
        doc["fields"].extend(fields)
        if doc_type != "UNKNOWN" and doc_type not in kinds:
            kinds.append(doc_type)
    doc["doc_type"] = kinds[0] if kinds else "UNKNOWN"
    doc["display_name"] = " / ".join(f"{kind} • {DOC_TYPES[kind][0]}" for kind in kinds) or UNKNOWN_NAME
    if not kinds:
        doc.update(needs_review=True, status_badge="Perlu tinjauan")


async def replay(snapshot, cached, start, *, automatic=False, error=None):
    run_id = snapshot["run_id"]
    source_dir = run_dir(cached["run_id"])
    dest = run_dir(run_id)
    for folder in ("inputs", "pages"):
        await asyncio.to_thread(shutil.copytree, source_dir / folder, dest / folder, dirs_exist_ok=True)
    # Existing review decisions belong to the run where they were originally submitted.
    snapshot["origin"] = "Cache" if automatic else "Rekaman demonstrasi"
    snapshot["status"] = "running"
    recorded_stages = cached["stages"]
    snapshot["stages"] = [
        {**entry, "status": "pending", "detail": "", "elapsed_ms": None, "subrows": None}
        for entry in recorded_stages
    ]
    for document in cached["documents"]:
        for page in document["pages"]:
            page["image_url"] = f"/api/runs/{run_id}/documents/{document['doc_id']}/pages/{page['page_num']}/image"
    for entry in recorded_stages:
        number = entry["stage"]
        stage(snapshot, number, "running", f"Memuat {entry['name'].lower()} tersimpan…")
        await asyncio.sleep(.12 if automatic else .35)
        if number == 1:
            snapshot["documents"] = [{**doc, "fields": []} for doc in cached["documents"]]
        elif number == 2:
            snapshot["documents"] = cached["documents"]
        elif number == 3:
            for key in ("case_meta", "rules", "findings", "ai_judge", "scores"):
                snapshot[key] = cached[key]
        elif number == 4:
            for key in ("verdict", "verdict_title", "verdict_reason", "recommended_action", "cta_finding_id", "audit"):
                snapshot[key] = cached[key]
            snapshot["audit"]["can_replay_cache"] = True
            if error:
                snapshot["audit"]["error_message"] = error
        stage(snapshot, number, "done", entry["detail"], entry["elapsed_ms"], entry["subrows"])
    finish(snapshot, start)


class TechnicalError(Exception):
    pass


async def live(snapshot, sources, start):
    run_id = snapshot["run_id"]
    dest = run_dir(run_id)
    pages_dir = dest / "pages"
    pages_dir.mkdir(parents=True, exist_ok=True)
    inputs = dest / "inputs"
    inputs.mkdir(exist_ok=True)
    stage_start = time.monotonic()
    stage(snapshot, 1, "running", "Menyiapkan halaman dokumen…")
    items = []
    digests = []
    async with httpx.AsyncClient() as client:
        async with asyncio.TaskGroup() as vision:
            xiaomi_probe = vision.create_task(XIAOMI.reachable())

            async def enhance(pages):
                reachable = await xiaomi_probe
                async with asyncio.TaskGroup() as page_tasks:
                    for page in pages:
                        page_tasks.create_task(enhance_page(page, client, reachable))

            for index, source in enumerate(sources, 1):
                source = await asyncio.to_thread(prepared_source, source, inputs / f"{source.doc_id}.pdf")
                content = await asyncio.to_thread(source.path.read_bytes)
                digest = source.original_sha256 or hashlib.sha256(content).hexdigest()
                pages = await asyncio.to_thread(load_pages, source, run_id, pages_dir)
                doc = summarize_document(source, pages, digest)
                snapshot["documents"].append(doc)
                items.append((doc, pages))
                digests.append(digest)
                vision.create_task(enhance(pages))
                snapshot["audit"]["input_sha256"] = digests[0] if len(digests) == 1 else hashlib.sha256(
                    b"".join(bytes.fromhex(item) for item in digests)
                ).hexdigest()
                stage(snapshot, 1, "running", f"Membaca dokumen {index} dari {len(sources)}…", ms_since(stage_start))
        for doc, pages in items:
            doc["extraction_method"] = " · ".join(sorted({page.method for page in pages}))
        all_pages = [page for _, pages in items for page in pages]
        snapshot["audit"]["ocr_engine"] = " · ".join(sorted({page.method for page in all_pages}))
        stage(snapshot, 1, "done", f"{len(all_pages)} halaman dirender pada 150 DPI.", ms_since(stage_start))

        stage_start = time.monotonic()
        stage(snapshot, 2, "running", "Menghubungkan nilai dengan area sumber…")
        page_types = {}
        errors = set()
        async with asyncio.TaskGroup() as tasks:
            batches = [(doc, [tasks.create_task(map_page(page, doc["doc_id"], client)) for page in pages])
                       for doc, pages in items]
        for doc, tasks in batches:
            mapped = [task.result() for task in tasks]
            final_document(doc, mapped, page_types)
            errors.update(error for _, _, error in mapped if error)
        errors.update(page.remote_note for page in all_pages if page.remote_note)
        if errors:
            snapshot["audit"]["error_message"] = " | ".join(sorted(errors))
        stage(snapshot, 2, "done", f"{sum(len(doc['fields']) for doc in snapshot['documents'])} bidang dipetakan.",
              ms_since(stage_start))

        stage_start = time.monotonic()
        subrows = {"deterministic": "Memeriksa aturan", "ai_judge": "Menunggu hasil aturan"}
        stage(snapshot, 3, "running", "Memeriksa bukti wajib dan rekonsiliasi…", subrows=subrows)
        snapshot.update(Verification(snapshot["documents"], page_types).run())
        subrows = {"deterministic": f"{len(snapshot['rules'])} aturan diperiksa",
                   "ai_judge": "Menilai konteks klinis"}
        stage(snapshot, 3, "running", "Aturan selesai, penilaian konteks berjalan…",
              ms_since(stage_start), subrows)
        assessment, judge_error = await judge(client, snapshot)
        snapshot["ai_judge"] = assessment
        snapshot["scores"]["judge_status"] = assessment["status"]
        if judge_error:
            errors.add(judge_error)
            message = " | ".join(sorted(errors))
            snapshot["audit"]["error_message"] = message
            raise TechnicalError(f"Layanan penilaian AI belum selesai. {message}")
        subrows["ai_judge"] = assessment["status"]
        stage(snapshot, 3, "done", "Aturan deterministik dan penilaian kontekstual selesai.",
              ms_since(stage_start), subrows)

    stage_start = time.monotonic()
    stage(snapshot, 4, "running", "Menyimpan hasil dan jejak audit…")
    stage(snapshot, 4, "done", snapshot["verdict_title"], ms_since(stage_start))
    finish(snapshot, start)


async def execute(snapshot, sources, *, mode="live", use_cache_fallback=True):
    start = time.monotonic()
    snapshot["status"] = "running"
    scenario_id = snapshot["scenario_id"]
    trace = db.cached(scenario_id) if scenario_id else None
    if mode == "replay":
        if not trace:
            fail(snapshot, start, "Rekaman demonstrasi belum tersedia.")
            return
        try:
            await replay(snapshot, trace, start)
        except OSError:
            LOGGER.exception("Failed to replay run %s", snapshot["run_id"])
            fail(snapshot, start, "Artefak rekaman tidak dapat dimuat.")
        return
    try:
        async with asyncio.timeout(RUN_TIMEOUT):
            await live(snapshot, sources, start)
    except Exception as exc:
        if isinstance(exc, TimeoutError):
            message = "Batas waktu 90 detik terlampaui. Verifikasi teknis belum selesai."
        elif isinstance(exc, TechnicalError):
            message = str(exc)
        else:
            LOGGER.exception("Verification failed for run %s", snapshot["run_id"])
            message = "Dokumen atau artefak verifikasi gagal diproses."
        if trace and use_cache_fallback:
            try:
                await replay(snapshot, trace, start, automatic=True, error=message)
                return
            except OSError:
                LOGGER.exception("Failed to load cached artifacts for run %s", snapshot["run_id"])
        fail(snapshot, start, message)
