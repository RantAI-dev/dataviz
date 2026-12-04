import asyncio
import hashlib
import io
import shutil
import time
from contextlib import asynccontextmanager
from typing import Annotated, Literal
from uuid import uuid4

import pymupdf
from fastapi import FastAPI, File, Form, Header, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from PIL import Image, ImageOps, ImageSequence, UnidentifiedImageError
from pydantic import BaseModel, Field

import db
from config import LLM, PROFILE, ROOT, XIAOMI
from ocr_engine import PDF_LOCK
from pipeline import execute, initialize, run_dir
from scenarios import SCENARIOS, Source

TASKS = set()


@asynccontextmanager
async def lifespan(_app):
    db.init()
    yield
    if TASKS:
        await asyncio.gather(*tuple(TASKS), return_exceptions=True)


app = FastAPI(title="BPJS AI Claim Verification Demo", version=PROFILE, lifespan=lifespan)
app.add_middleware(
    CORSMiddleware, allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_methods=["GET", "POST", "OPTIONS"], allow_headers=["*"],
)


class ScenarioRun(BaseModel):
    scenario_id: str
    mode: Literal["live", "replay"] = "live"
    use_cache_fallback: bool = True


class Review(BaseModel):
    reviewer_name: str = Field(min_length=1)
    decision: str = Field(min_length=1)
    note: str
    cited_evidence_ids: list[str] = Field(default_factory=list)


def require_run(run_id):
    snapshot = db.get(run_id)
    if snapshot is None:
        raise HTTPException(404, "Run tidak ditemukan.")
    return snapshot


def enqueue(run_id, scenario_id, sources, **options):
    snapshot = initialize(run_id, scenario_id)
    task = asyncio.create_task(execute(snapshot, sources, **options))
    TASKS.add(task)
    task.add_done_callback(TASKS.discard)
    return {"run_id": run_id, "status": "queued"}


@app.get("/api/health")
async def health():
    return {"ok": True, "profile": PROFILE,
            "ocr_engines": {"native": "pymupdf", "local_ocr": "rapidocr",
                            "remote_vlm_ocr": {"enabled": XIAOMI.configured,
                                               "name": XIAOMI.model or "xiaomi-ocr-0",
                                               "reachable": await XIAOMI.reachable()}},
            "llm": {"configured": LLM.configured, "model": LLM.model, "provider": LLM.host}}


@app.get("/api/scenarios")
def scenarios():
    return {"scenarios": [scenario.public(bool(db.cached(scenario.id))) for scenario in SCENARIOS.values()]}


@app.post("/api/runs")
async def start_run(request: ScenarioRun):
    scenario = SCENARIOS.get(request.scenario_id)
    if not scenario:
        raise HTTPException(404, "Skenario tidak ditemukan.")
    return enqueue(uuid4().hex, scenario.id, scenario.sources,
                   mode=request.mode, use_cache_fallback=request.use_cache_fallback)


def store_upload(original, destination):
    if b"%PDF-" in original[:1024]:
        try:
            with PDF_LOCK, pymupdf.open(stream=original, filetype="pdf") as pdf:
                if pdf.needs_pass or not pdf.page_count:
                    raise ValueError("PDF terkunci atau tidak memiliki halaman.")
        except pymupdf.FileDataError as exc:
            raise ValueError("PDF tidak dapat dibuka.") from exc
        destination.write_bytes(original)
        return False
    try:
        with Image.open(io.BytesIO(original)) as image:
            frames = [ImageOps.exif_transpose(frame).convert("RGB") for frame in ImageSequence.Iterator(image)]
            frames[0].save(destination, "PDF", save_all=True, append_images=frames[1:])
            return True
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as exc:
        raise ValueError("Unggah PDF atau gambar yang dapat dibuka.") from exc


@app.post("/api/runs/upload")
async def start_upload(files: Annotated[list[UploadFile], File()],
                       profile_id: Annotated[str, Form()] = PROFILE):
    if profile_id != PROFILE:
        raise HTTPException(422, "Profil verifikasi tidak didukung.")
    if not files:
        raise HTTPException(422, "Sedikitnya satu dokumen diperlukan.")
    run_id = uuid4().hex
    inputs = run_dir(run_id) / "inputs"
    inputs.mkdir(parents=True)
    sources = []
    try:
        for index, file in enumerate(files, 1):
            doc_id = f"upload-{index:03d}"
            destination = inputs / f"{doc_id}.pdf"
            raw = await file.read()
            try:
                force_pixels = await asyncio.to_thread(store_upload, raw, destination)
            except ValueError as exc:
                raise HTTPException(422, str(exc)) from exc
            name = (file.filename or destination.name).replace("\\", "/").rsplit("/", 1)[-1]
            sources.append(Source(destination, name, doc_id, force_pixels, hashlib.sha256(raw).hexdigest()))
    except BaseException:
        await asyncio.to_thread(shutil.rmtree, run_dir(run_id))
        raise
    finally:
        for file in files:
            await file.close()
    return enqueue(run_id, None, sources)


@app.get("/api/runs/{run_id}")
def run_snapshot(run_id: str):
    return require_run(run_id)


@app.get("/api/runs/{run_id}/events")
async def run_events(run_id: str, request: Request,
                     last_event_id: Annotated[str | None, Header()] = None):
    require_run(run_id)
    try:
        after = max(0, int(last_event_id or 0))
    except ValueError as exc:
        raise HTTPException(400, "Last-Event-ID harus berupa nomor urut.") from exc

    async def stream():
        nonlocal after
        last_sent = time.monotonic()
        while not await request.is_disconnected():
            snapshot = db.get(run_id)
            pending = db.events(run_id, after)
            for entry in pending:
                after = entry["seq"]
                yield f"id: {after}\nevent: {entry['type']}\ndata: {entry['data']}\n\n"
                last_sent = time.monotonic()
                if entry["type"] in ("run_complete", "run_error"):
                    return
            if snapshot["status"] in ("completed", "error") and not pending:
                return
            if time.monotonic() - last_sent > 10:
                yield ": keep-alive\n\n"
                last_sent = time.monotonic()
            await asyncio.sleep(.15)

    return StreamingResponse(stream(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


@app.post("/api/runs/{run_id}/review")
def record_review(run_id: str, review: Review):
    try:
        result = db.review(run_id, review.model_dump())
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    if result is None:
        raise HTTPException(404, "Run tidak ditemukan.")
    return result


def require_document(run_id, doc_id):
    snapshot = require_run(run_id)
    document = next((doc for doc in snapshot["documents"] if doc["doc_id"] == doc_id), None)
    if not document:
        raise HTTPException(404, "Dokumen tidak ditemukan.")
    return document


@app.get("/api/runs/{run_id}/documents/{doc_id}/pages/{page_num}/image")
def page_image(run_id: str, doc_id: str, page_num: int):
    document = require_document(run_id, doc_id)
    path = run_dir(run_id) / "pages" / f"{doc_id}_p{page_num}.png"
    if not any(page["page_num"] == page_num for page in document["pages"]) or not path.is_file():
        raise HTTPException(404, "Halaman tidak ditemukan.")
    return FileResponse(path, media_type="image/png")


@app.get("/api/runs/{run_id}/documents/{doc_id}/pdf")
def download_pdf(run_id: str, doc_id: str):
    require_document(run_id, doc_id)
    path = run_dir(run_id) / "inputs" / f"{doc_id}.pdf"
    if not path.is_file():
        raise HTTPException(404, "PDF tidak ditemukan.")
    return FileResponse(path, media_type="application/pdf")


frontend = ROOT.parent / "frontend" / "dist"
if (frontend / "index.html").is_file():
    app.mount("/", StaticFiles(directory=frontend, html=True), name="frontend")
