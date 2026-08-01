"""
Revision Register — backend
A deterministic, rule-based revision scheduler (Leitner box system).
No AI/ML anywhere — every decision below is a plain if/else rule.
"""

import sqlite3
from datetime import date, timedelta
from pathlib import Path

from flask import Flask, g, jsonify, request
from flask_cors import CORS

DB_PATH = Path(__file__).parent / "register.db"

app = Flask(__name__, static_folder=None)
CORS(app)

# Box number -> how many days until the topic is due again.
BOX_INTERVALS = {1: 1, 2: 3, 3: 7, 4: 16, 5: 35}
MAX_BOX = 5


def get_db():
    if "db" not in g:
        g.db = sqlite3.connect(DB_PATH)
        g.db.row_factory = sqlite3.Row
        g.db.execute("PRAGMA foreign_keys = ON")
    return g.db


@app.teardown_appcontext
def close_db(exception=None):
    db = g.pop("db", None)
    if db is not None:
        db.close()


def init_db():
    db = sqlite3.connect(DB_PATH)
    db.execute(
        """
        CREATE TABLE IF NOT EXISTS entries (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            subject TEXT NOT NULL,
            topic TEXT NOT NULL,
            box INTEGER NOT NULL DEFAULT 1,
            last_revised TEXT,
            next_due TEXT NOT NULL,
            revision_count INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL
        )
        """
    )
    db.execute(
        """
        CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY,
            value TEXT
        )
        """
    )
    db.commit()
    db.close()


def today_str():
    return date.today().isoformat()


def row_to_dict(row):
    d = dict(row)
    due_date = date.fromisoformat(d["next_due"])
    d["days_overdue"] = (date.today() - due_date).days
    d["is_due"] = d["days_overdue"] >= 0
    return d


# ---------- Routes ----------

@app.get("/api/entries")
def list_entries():
    db = get_db()
    rows = db.execute(
        "SELECT * FROM entries ORDER BY subject, topic"
    ).fetchall()
    return jsonify([row_to_dict(r) for r in rows])


@app.get("/api/today")
def entries_due_today():
    """Rule: an entry is 'due' the moment today's date reaches next_due.
    Sorted so the most-overdue, lowest-box (weakest) topics come first —
    that ordering IS the priority logic, no scoring model involved."""
    db = get_db()
    rows = db.execute("SELECT * FROM entries").fetchall()
    due = [row_to_dict(r) for r in rows if row_to_dict(r)["is_due"]]
    due.sort(key=lambda e: (-e["days_overdue"], e["box"]))
    return jsonify(due)


@app.post("/api/entries")
def add_entry():
    data = request.get_json(force=True)
    subject = (data.get("subject") or "").strip()
    topic = (data.get("topic") or "").strip()
    if not subject or not topic:
        return jsonify({"error": "subject and topic are required"}), 400

    db = get_db()
    now = today_str()
    db.execute(
        """INSERT INTO entries (subject, topic, box, last_revised, next_due, revision_count, created_at)
           VALUES (?, ?, 1, NULL, ?, 0, ?)""",
        (subject, topic, now, now),
    )
    db.commit()
    return jsonify({"status": "added"}), 201


@app.post("/api/entries/<int:entry_id>/revise")
def revise_entry(entry_id):
    """Rule-based box movement:
    - 'easy'  -> box climbs by one (max 5), next_due pushed out further
    - 'hard'  -> box resets to 1, next_due is tomorrow
    """
    data = request.get_json(force=True)
    result = data.get("result")
    if result not in ("easy", "hard"):
        return jsonify({"error": "result must be 'easy' or 'hard'"}), 400

    db = get_db()
    row = db.execute("SELECT * FROM entries WHERE id = ?", (entry_id,)).fetchone()
    if row is None:
        return jsonify({"error": "not found"}), 404

    if result == "easy":
        new_box = min(row["box"] + 1, MAX_BOX)
    else:
        new_box = 1

    interval = BOX_INTERVALS[new_box]
    next_due = (date.today() + timedelta(days=interval)).isoformat()

    db.execute(
        """UPDATE entries
           SET box = ?, last_revised = ?, next_due = ?, revision_count = revision_count + 1
           WHERE id = ?""",
        (new_box, today_str(), next_due, entry_id),
    )
    db.commit()
    return jsonify({"status": "updated", "new_box": new_box, "next_due": next_due})


@app.delete("/api/entries/<int:entry_id>")
def delete_entry(entry_id):
    db = get_db()
    db.execute("DELETE FROM entries WHERE id = ?", (entry_id,))
    db.commit()
    return jsonify({"status": "deleted"})


@app.get("/api/settings")
def get_settings():
    db = get_db()
    rows = db.execute("SELECT key, value FROM settings").fetchall()
    return jsonify({r["key"]: r["value"] for r in rows})


@app.post("/api/settings")
def save_settings():
    data = request.get_json(force=True)
    db = get_db()
    for key, value in data.items():
        db.execute(
            "INSERT INTO settings (key, value) VALUES (?, ?) "
            "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            (key, str(value)),
        )
    db.commit()
    return jsonify({"status": "saved"})


@app.get("/api/summary")
def summary():
    """Plain arithmetic, no model: readiness = avg(box)/MAX_BOX * 100."""
    db = get_db()
    rows = db.execute("SELECT * FROM entries").fetchall()
    total = len(rows)
    if total == 0:
        return jsonify({"total": 0, "due_today": 0, "readiness_pct": 0})

    due_today = sum(1 for r in rows if row_to_dict(r)["is_due"])
    avg_box = sum(r["box"] for r in rows) / total
    readiness_pct = round((avg_box / MAX_BOX) * 100)
    return jsonify({"total": total, "due_today": due_today, "readiness_pct": readiness_pct})


# ---------- Serve frontend ----------
from flask import send_from_directory

FRONTEND_DIR = Path(__file__).parent.parent / "frontend"


@app.get("/")
def serve_index():
    return send_from_directory(FRONTEND_DIR, "index.html")


@app.get("/<path:filename>")
def serve_static(filename):
    return send_from_directory(FRONTEND_DIR, filename)


if __name__ == "__main__":
    init_db()
    app.run(debug=True, port=5000)
