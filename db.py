"""
Database layer supporting persistent PostgreSQL (Neon) in production
and SQLite fallback for local development.

Key guarantee: All schema migrations and initial seeds are 100% idempotent.
Once `initial_seed_v1` is recorded in `system_meta`, redeploys or restarts
will NEVER reset, overwrite, or delete teacher changes or student records.
"""

import os
import re
import sqlite3
import json
from datetime import datetime, timezone
from contextlib import contextmanager
from werkzeug.security import generate_password_hash

DATABASE_URL = os.environ.get("DATABASE_URL", "").strip()
if DATABASE_URL.startswith("postgres://"):
    DATABASE_URL = "postgresql://" + DATABASE_URL[len("postgres://"):]

IS_POSTGRES = DATABASE_URL.startswith("postgresql://")

if IS_POSTGRES:
    import psycopg2
    import psycopg2.extras

LOCAL_DB_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "local_dev.db")


def utcnow_iso():
    return datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")


def _translate_sql(sql: str) -> str:
    """Translate ? placeholders to %s when running on PostgreSQL."""
    if not IS_POSTGRES:
        return sql
    # Replace ? outside single-quoted strings
    out = []
    in_quote = False
    i = 0
    while i < len(sql):
        ch = sql[i]
        if ch == "'" and (i == 0 or sql[i - 1] != "\\"):
            in_quote = not in_quote
            out.append(ch)
        elif ch == "?" and not in_quote:
            out.append("%s")
        else:
            out.append(ch)
        i += 1
    return "".join(out)


class DBConnection:
    """Unified thin wrapper around psycopg2 / sqlite3 connections."""

    def __init__(self, conn, is_pg: bool):
        self._conn = conn
        self.is_pg = is_pg

    def execute(self, sql: str, params=None):
        params = params or ()
        q = _translate_sql(sql)
        if self.is_pg:
            cur = self._conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor)
            cur.execute(q, params)
            return cur
        else:
            cur = self._conn.cursor()
            cur.execute(q, params)
            return cur

    def fetchone(self, sql: str, params=None):
        cur = self.execute(sql, params)
        row = cur.fetchone()
        cur.close()
        return dict(row) if row is not None else None

    def fetchall(self, sql: str, params=None):
        cur = self.execute(sql, params)
        rows = cur.fetchall()
        cur.close()
        return [dict(r) for r in rows]

    def insert_returning_id(self, sql: str, params=None) -> int:
        params = params or ()
        if self.is_pg:
            q = _translate_sql(sql)
            if "RETURNING" not in q.upper():
                q = q.rstrip().rstrip(";") + " RETURNING id"
            cur = self._conn.cursor()
            cur.execute(q, params)
            new_id = cur.fetchone()[0]
            cur.close()
            return int(new_id)
        else:
            cur = self._conn.cursor()
            cur.execute(sql, params)
            new_id = cur.lastrowid
            cur.close()
            return int(new_id)

    def commit(self):
        self._conn.commit()

    def rollback(self):
        self._conn.rollback()

    def close(self):
        self._conn.close()


@contextmanager
def get_db():
    if IS_POSTGRES:
        try:
            conn = psycopg2.connect(DATABASE_URL, connect_timeout=15)
        except Exception as exc:
            if "channel_binding" in str(exc).lower() and "channel_binding=" in DATABASE_URL:
                fallback_url = re.sub(r"[&?]channel_binding=[^&]*", "", DATABASE_URL)
                conn = psycopg2.connect(fallback_url, connect_timeout=15)
            else:
                raise
        db = DBConnection(conn, True)
    else:
        conn = sqlite3.connect(LOCAL_DB_PATH, timeout=20)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON")
        db = DBConnection(conn, False)
    try:
        yield db
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def init_db():
    """Create tables if not exist, ensure default teacher account, and run one-time seed."""
    pk = "SERIAL PRIMARY KEY" if IS_POSTGRES else "INTEGER PRIMARY KEY AUTOINCREMENT"
    bool_true = "TRUE" if IS_POSTGRES else "1"
    ts_default = "CURRENT_TIMESTAMP"

    schema_statements = [
        f"""
        CREATE TABLE IF NOT EXISTS system_meta (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )
        """,
        f"""
        CREATE TABLE IF NOT EXISTS teachers (
            id {pk},
            username TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL,
            display_name TEXT NOT NULL,
            created_at TEXT NOT NULL
        )
        """,
        f"""
        CREATE TABLE IF NOT EXISTS students (
            id {pk},
            full_name TEXT NOT NULL,
            class_name TEXT NOT NULL,
            name_key TEXT UNIQUE NOT NULL,
            pin TEXT DEFAULT '',
            avatar TEXT DEFAULT '🦊',
            xp INTEGER DEFAULT 0,
            level INTEGER DEFAULT 1,
            streak_days INTEGER DEFAULT 1,
            best_combo INTEGER DEFAULT 0,
            last_active_at TEXT,
            current_activity TEXT DEFAULT '',
            created_at TEXT NOT NULL
        )
        """,
        f"""
        CREATE TABLE IF NOT EXISTS lessons (
            id {pk},
            lesson_code TEXT NOT NULL,
            title_en TEXT NOT NULL,
            title_vi TEXT NOT NULL,
            level_tag TEXT DEFAULT 'A2–B1',
            theme_color TEXT DEFAULT '#0f766e',
            theory_json TEXT NOT NULL,
            sort_order INTEGER DEFAULT 0,
            is_published INTEGER DEFAULT 1,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )
        """,
        f"""
        CREATE TABLE IF NOT EXISTS sections (
            id {pk},
            lesson_id INTEGER NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
            section_code TEXT NOT NULL,
            title_vi TEXT NOT NULL,
            instruction_vi TEXT DEFAULT '',
            game_type TEXT NOT NULL,
            skill_tag TEXT NOT NULL,
            passage_title TEXT DEFAULT '',
            passage_text TEXT DEFAULT '',
            word_bank_json TEXT DEFAULT '[]',
            sort_order INTEGER DEFAULT 0
        )
        """,
        f"""
        CREATE TABLE IF NOT EXISTS questions (
            id {pk},
            section_id INTEGER NOT NULL REFERENCES sections(id) ON DELETE CASCADE,
            lesson_id INTEGER NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
            q_number INTEGER NOT NULL,
            prompt TEXT NOT NULL,
            extra_data_json TEXT DEFAULT '{{}}',
            correct_answer TEXT NOT NULL,
            explanation TEXT DEFAULT '',
            sort_order INTEGER DEFAULT 0
        )
        """,
        f"""
        CREATE TABLE IF NOT EXISTS attempts (
            id {pk},
            student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
            lesson_id INTEGER NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
            section_id INTEGER REFERENCES sections(id) ON DELETE SET NULL,
            mode TEXT DEFAULT 'quest',
            score INTEGER DEFAULT 0,
            total_questions INTEGER DEFAULT 0,
            xp_earned INTEGER DEFAULT 0,
            max_combo INTEGER DEFAULT 0,
            duration_seconds INTEGER DEFAULT 0,
            completed_at TEXT NOT NULL
        )
        """,
        f"""
        CREATE TABLE IF NOT EXISTS answer_logs (
            id {pk},
            attempt_id INTEGER REFERENCES attempts(id) ON DELETE CASCADE,
            student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
            lesson_id INTEGER NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
            section_id INTEGER REFERENCES sections(id) ON DELETE SET NULL,
            question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
            skill_tag TEXT NOT NULL,
            student_answer TEXT DEFAULT '',
            is_correct INTEGER NOT NULL,
            time_spent_ms INTEGER DEFAULT 0,
            created_at TEXT NOT NULL
        )
        """,
        f"""
        CREATE TABLE IF NOT EXISTS theory_reads (
            id {pk},
            student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
            lesson_id INTEGER NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
            read_at TEXT NOT NULL,
            UNIQUE(student_id, lesson_id)
        )
        """,
        "CREATE INDEX IF NOT EXISTS idx_sections_lesson ON sections(lesson_id)",
        "CREATE INDEX IF NOT EXISTS idx_questions_section ON questions(section_id)",
        "CREATE INDEX IF NOT EXISTS idx_questions_lesson ON questions(lesson_id)",
        "CREATE INDEX IF NOT EXISTS idx_attempts_student ON attempts(student_id)",
        "CREATE INDEX IF NOT EXISTS idx_answer_logs_student ON answer_logs(student_id)",
        "CREATE INDEX IF NOT EXISTS idx_answer_logs_question ON answer_logs(question_id)",
        "CREATE INDEX IF NOT EXISTS idx_answer_logs_skill ON answer_logs(skill_tag)",
    ]

    with get_db() as db:
        for stmt in schema_statements:
            db.execute(stmt)

        # Ensure default teacher account hainguyen exists (idempotent: never overwrites password if teacher changed it later)
        existing_teacher = db.fetchone("SELECT id FROM teachers WHERE username = ?", ("hainguyen",))
        if not existing_teacher:
            db.execute(
                "INSERT INTO teachers (username, password_hash, display_name, created_at) VALUES (?, ?, ?, ?)",
                (
                    "hainguyen",
                    generate_password_hash("136maianhtuan"),
                    "Cô/Thầy Hải Nguyễn",
                    utcnow_iso(),
                ),
            )

        # One-time initial seed of the 5 uploaded lessons.
        # Protected by system_meta['initial_seed_v1'] so subsequent redeploys NEVER reset teacher edits or deletions!
        seeded = db.fetchone("SELECT value FROM system_meta WHERE key = ?", ("initial_seed_v1",))
        if not seeded:
            from seed_lessons import get_initial_lessons
            lessons_data = get_initial_lessons()
            now = utcnow_iso()
            for idx, ldata in enumerate(lessons_data):
                lesson_id = db.insert_returning_id(
                    """
                    INSERT INTO lessons (
                        lesson_code, title_en, title_vi, level_tag, theme_color,
                        theory_json, sort_order, is_published, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
                    """,
                    (
                        ldata["lesson_code"],
                        ldata["title_en"],
                        ldata["title_vi"],
                        ldata["level_tag"],
                        ldata["theme_color"],
                        json.dumps(ldata["theory"], ensure_ascii=False),
                        idx + 1,
                        now,
                        now,
                    ),
                )
                for s_idx, sec in enumerate(ldata["sections"]):
                    sec_id = db.insert_returning_id(
                        """
                        INSERT INTO sections (
                            lesson_id, section_code, title_vi, instruction_vi,
                            game_type, skill_tag, passage_title, passage_text,
                            word_bank_json, sort_order
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            lesson_id,
                            sec["section_code"],
                            sec["title_vi"],
                            sec.get("instruction_vi", ""),
                            sec["game_type"],
                            sec["skill_tag"],
                            sec.get("passage_title", ""),
                            sec.get("passage_text", ""),
                            json.dumps(sec.get("word_bank", []), ensure_ascii=False),
                            s_idx + 1,
                        ),
                    )
                    for q_idx, q in enumerate(sec["questions"]):
                        db.execute(
                            """
                            INSERT INTO questions (
                                section_id, lesson_id, q_number, prompt,
                                extra_data_json, correct_answer, explanation, sort_order
                            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                            """,
                            (
                                sec_id,
                                lesson_id,
                                q["q_number"],
                                q["prompt"],
                                json.dumps(q.get("extra_data", {}), ensure_ascii=False),
                                q["correct_answer"],
                                q.get("explanation", ""),
                                q_idx + 1,
                            ),
                        )

            db.execute(
                "INSERT INTO system_meta (key, value, updated_at) VALUES (?, ?, ?)",
                ("initial_seed_v1", "done", now),
            )
