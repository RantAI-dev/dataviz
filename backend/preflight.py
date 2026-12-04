"""Build verified curated traces with: uv run python preflight.py."""

import argparse
import asyncio
import hashlib
from uuid import uuid4

import db
from pipeline import execute, initialize, run_dir
from scenarios import SCENARIOS


def check_trace(snapshot, scenario):
    if snapshot["status"] != "completed" or snapshot["verdict"] != scenario.expected_verdict:
        raise ValueError(f"target {scenario.expected_verdict}, hasil {snapshot['verdict']}: "
                         f"{snapshot['audit']['error_message'] or snapshot['verdict_reason']}")
    docs = snapshot["documents"]
    if not any(field["bbox"] for doc in docs for field in doc["fields"]):
        raise ValueError("Kotak bukti belum tersedia.")
    for doc in docs:
        for page in doc["pages"]:
            path = run_dir(snapshot["run_id"]) / "pages" / f"{doc['doc_id']}_p{page['page_num']}.png"
            if hashlib.sha256(path.read_bytes()).hexdigest() != page["image_sha256"]:
                raise ValueError(f"Hash PNG berbeda pada {path.name}.")
    if scenario.id == "s1_approved" and snapshot["scores"]["total"] != 100:
        raise ValueError("Skor master harus 100.")
    if scenario.id == "s2_missing":
        finding = next((item for item in snapshot["findings"] if item["primary_field_key"] == "final_diagnosis"), {})
        pair = finding.get("compare_target")
        if not pair or pair["left_raw_value"] is not None or pair["right_raw_value"] != "J18.9":
            raise ValueError("Bukti perbandingan diagnosis belum tepat.")
        if not any(item["primary_field_key"] == "receipt_date" and item["badge"] == "Tertutup"
                   for item in snapshot["findings"]):
            raise ValueError("Tanggal kuitansi tertutup belum terdeteksi.")
    if scenario.id == "s3_fraud":
        finding = next((item for item in snapshot["findings"] if item["rule_id"] == "RULE-AF-01"), {})
        pair = finding.get("compare_target")
        if not pair or (pair["left_page_num"], pair["right_page_num"]) != (1, 3):
            raise ValueError("Duplikat harus menunjuk halaman 1 dan 3.")
        if snapshot["case_meta"]["total_billing_display"] != "Rp7.850.000":
            raise ValueError("Total billing deduplikasi berbeda.")
    if scenario.id == "s4_handwritten":
        for doc in docs:
            if doc["filename"].startswith("M") and "PyMuPDF Native" in doc["extraction_method"]:
                raise ValueError("Sampel fisik harus dibaca dari piksel.")
        if not any(item["primary_field_key"] == "note_date" and item["badge"] == "Kosong"
                   for item in snapshot["findings"]):
            raise ValueError("Tanggal nota kosong belum terdeteksi.")


async def preflight(ids):
    db.init()
    failures = []
    for scenario_id in ids:
        scenario = SCENARIOS[scenario_id]
        run_id = uuid4().hex
        print(f"{scenario_id} · {run_id} · memproses", flush=True)
        snapshot = initialize(run_id, scenario_id)
        await execute(snapshot, scenario.sources, use_cache_fallback=False)
        try:
            check_trace(snapshot, scenario)
        except ValueError as exc:
            failures.append(scenario_id)
            print(f"{scenario_id} · GAGAL · {exc}", flush=True)
        else:
            db.set_cache(scenario_id, run_id)
            print(f"{scenario_id} · {snapshot['verdict']} · {snapshot['scores']['total']:g}/100 · cache siap",
                  flush=True)
    return bool(failures)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("scenario_ids", nargs="*", metavar="SCENARIO_ID")
    args = parser.parse_args()
    if invalid := set(args.scenario_ids) - SCENARIOS.keys():
        parser.error(f"skenario tidak ditemukan: {', '.join(sorted(invalid))}")
    raise SystemExit(asyncio.run(preflight(args.scenario_ids or SCENARIOS)))
