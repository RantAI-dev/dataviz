import json
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from uuid import uuid4

from config import STORAGE

DB_PATH = STORAGE / "bpjs_demo.db"


def now():
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds")


def dumps(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


@contextmanager
def connect():
    connection = sqlite3.connect(DB_PATH, timeout=5)
    try:
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA foreign_keys = ON")
        with connection:
            yield connection
    finally:
        connection.close()


def init():
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    with connect() as connection:
        connection.execute("PRAGMA journal_mode = WAL")
        connection.executescript("""
            CREATE TABLE IF NOT EXISTS runs (
                id TEXT PRIMARY KEY,
                snapshot TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS events (
                run_id TEXT NOT NULL REFERENCES runs(id),
                seq INTEGER NOT NULL,
                type TEXT NOT NULL,
                data TEXT NOT NULL,
                PRIMARY KEY (run_id, seq)
            );
            CREATE TABLE IF NOT EXISTS reviewer_actions (
                id TEXT PRIMARY KEY,
                run_id TEXT NOT NULL REFERENCES runs(id),
                data TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS cache (
                scenario_id TEXT PRIMARY KEY,
                run_id TEXT NOT NULL REFERENCES runs(id)
            );
        """)


def create(snapshot):
    with connect() as connection:
        connection.execute("INSERT INTO runs VALUES (?, ?)", (snapshot["run_id"], dumps(snapshot)))


def persist(snapshot, event_type=None, payload=None):
    run_id = snapshot["run_id"]
    with connect() as connection:
        connection.execute("BEGIN IMMEDIATE")
        current = connection.execute("SELECT snapshot FROM runs WHERE id = ?", (run_id,)).fetchone()
        snapshot["reviewer_actions"] = json.loads(current["snapshot"])["reviewer_actions"]
        connection.execute("UPDATE runs SET snapshot = ? WHERE id = ?", (dumps(snapshot), run_id))
        if event_type:
            seq = connection.execute("SELECT COALESCE(MAX(seq), 0) + 1 FROM events WHERE run_id = ?",
                                     (run_id,)).fetchone()[0]
            data = {"seq": seq, **payload}
            connection.execute("INSERT INTO events VALUES (?, ?, ?, ?)", (run_id, seq, event_type, dumps(data)))


def get(run_id):
    with connect() as connection:
        row = connection.execute("SELECT snapshot FROM runs WHERE id = ?", (run_id,)).fetchone()
    return json.loads(row["snapshot"]) if row else None


def events(run_id, after=0):
    with connect() as connection:
        rows = connection.execute(
            "SELECT seq, type, data FROM events WHERE run_id = ? AND seq > ? ORDER BY seq",
            (run_id, after),
        ).fetchall()
    return [dict(row) for row in rows]


def review(run_id, review_data):
    with connect() as connection:
        connection.execute("BEGIN IMMEDIATE")
        row = connection.execute("SELECT snapshot FROM runs WHERE id = ?", (run_id,)).fetchone()
        if not row:
            return None
        snapshot = json.loads(row["snapshot"])
        evidence_ids = {field["evidence_id"] for doc in snapshot["documents"] for field in doc["fields"]}
        if not set(review_data["cited_evidence_ids"]) <= evidence_ids:
            raise ValueError("Sitasi bukti tidak ditemukan dalam run ini.")
        action = {"id": uuid4().hex, **review_data, "created_at": now()}
        snapshot["reviewer_actions"].append(action)
        connection.execute("INSERT INTO reviewer_actions VALUES (?, ?, ?)", (action["id"], run_id, dumps(action)))
        connection.execute("UPDATE runs SET snapshot = ? WHERE id = ?", (dumps(snapshot), run_id))
    return snapshot["reviewer_actions"]


def cached(scenario_id):
    with connect() as connection:
        row = connection.execute(
            "SELECT runs.snapshot FROM cache JOIN runs ON cache.run_id = runs.id WHERE cache.scenario_id = ?",
            (scenario_id,),
        ).fetchone()
    if not row:
        return None
    snapshot = json.loads(row["snapshot"])
    base = STORAGE / "runs" / snapshot["run_id"]
    if not all((base / "inputs" / f"{doc['doc_id']}.pdf").is_file()
               and all((base / "pages" / f"{doc['doc_id']}_p{page['page_num']}.png").is_file()
                       for page in doc["pages"])
               for doc in snapshot["documents"]):
        return None
    return snapshot


def set_cache(scenario_id, run_id):
    with connect() as connection:
        connection.execute("INSERT INTO cache VALUES (?, ?) ON CONFLICT(scenario_id) DO UPDATE "
                           "SET run_id = excluded.run_id", (scenario_id, run_id))
