"""
LexiQuest — Game-Based English Learning Platform (Ages 12–15)
Flask Backend API with Neon PostgreSQL Persistence, Smart Auto-Grading,
Live Student Activity Tracking, Weakness Analytics, and PDF/DOCX Exam Auto-Splitter.
"""

import os
import re
import io
import csv
import json
import hmac
import time
import base64
import hashlib
import random
import unicodedata
from urllib.parse import quote
from functools import wraps
from datetime import datetime, timezone
from flask import Flask, request, jsonify, send_from_directory, Response
from werkzeug.security import check_password_hash

from db import get_db, init_db, utcnow_iso, IS_POSTGRES
from parser import extract_text_from_file, parse_exam_and_answers

app = Flask(__name__, static_folder="static", static_url_path="/static")
app.config["MAX_CONTENT_LENGTH"] = 25 * 1024 * 1024  # 25 MB upload limit

SECRET_KEY = os.environ.get("SECRET_KEY", "lexiquest-persistent-secret-2026-hainguyen")

# Initialize database schema & one-time idempotent seed on startup
init_db()


# ---------------------------------------------------------------------------
# Lightweight Signed Token Auth (no external JWT dependency required)
# ---------------------------------------------------------------------------

def _make_token(payload: dict, ttl_seconds: int = 86400 * 14) -> str:
    data = dict(payload)
    data["exp"] = int(time.time()) + ttl_seconds
    raw = json.dumps(data, separators=(",", ":")).encode("utf-8")
    b64 = base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")
    sig = hmac.new(SECRET_KEY.encode("utf-8"), b64.encode("ascii"), hashlib.sha256).hexdigest()
    return f"{b64}.{sig}"


def _verify_token(token: str):
    if not token or "." not in token:
        return None
    b64, sig = token.split(".", 1)
    expected = hmac.new(SECRET_KEY.encode("utf-8"), b64.encode("ascii"), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(sig, expected):
        return None
    pad = "=" * (-len(b64) % 4)
    try:
        data = json.loads(base64.urlsafe_b64decode(b64 + pad).decode("utf-8"))
    except Exception:
        return None
    if data.get("exp", 0) < int(time.time()):
        return None
    return data


def _get_auth_payload():
    auth = request.headers.get("Authorization", "")
    if auth.startswith("Bearer "):
        return _verify_token(auth[7:].strip())
    token = request.args.get("token", "")
    if token:
        return _verify_token(token)
    return None


def require_student(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        payload = _get_auth_payload()
        if not payload or payload.get("role") != "student":
            return jsonify({"error": "Vui lòng đăng nhập tài khoản học sinh."}), 401
        request.user = payload
        return fn(*args, **kwargs)
    return wrapper


def require_teacher(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        payload = _get_auth_payload()
        if not payload or payload.get("role") != "teacher":
            return jsonify({"error": "Chỉ giáo viên mới có quyền truy cập."}), 403
        request.user = payload
        return fn(*args, **kwargs)
    return wrapper


# ---------------------------------------------------------------------------
# Smart English Auto-Grading Engine
# ---------------------------------------------------------------------------

CONTRACTIONS = [
    ("don't", "do not"),
    ("doesn't", "does not"),
    ("didn't", "did not"),
    ("hadn't", "had not"),
    ("hasn't", "has not"),
    ("haven't", "have not"),
    ("won't", "will not"),
    ("wouldn't", "would not"),
    ("can't", "cannot"),
    ("couldn't", "could not"),
    ("shouldn't", "should not"),
    ("isn't", "is not"),
    ("aren't", "are not"),
    ("wasn't", "was not"),
    ("weren't", "were not"),
    ("i'm", "i am"),
    ("i've", "i have"),
    ("i'd", "i would"),
    ("i'll", "i will"),
    ("it's", "it is"),
    ("that's", "that is"),
    ("there's", "there is"),
    ("let's", "let us"),
    ("we're", "we are"),
    ("we've", "we have"),
    ("they're", "they are"),
    ("she's", "she is"),
    ("he's", "he is"),
]

UK_US_MAP = {
    "practise": "practice",
    "organise": "organize",
    "organises": "organizes",
    "labelled": "labeled",
    "travelled": "traveled",
    "cancelled": "canceled",
    "realise": "realize",
    "apologise": "apologize",
    "apologised": "apologized",
    "recognise": "recognize",
    "sceptical": "skeptical",
    "systematise": "systematize",
    "generalised": "generalized",
    "favourite": "favorite",
    "tyre": "tire",
    "tyres": "tires",
    "programme": "program",
    "neighbours": "neighbors",
}


def normalize_en(text: str, strip_punct: bool = True) -> str:
    s = (text or "").strip().lower()
    s = s.replace("’", "'").replace("‘", "'").replace("“", '"').replace("”", '"').replace("…", "...")
    s = re.sub(r"\s+", " ", s)
    for short, full in CONTRACTIONS:
        s = re.sub(rf"\b{re.escape(short)}\b", full, s)
    # Normalize UK/US spelling
    words = s.split(" ")
    norm_words = []
    for w in words:
        core = re.sub(r"^[^a-z0-9']+|[^a-z0-9']+$", "", w)
        if core in UK_US_MAP:
            w = w.replace(core, UK_US_MAP[core])
        norm_words.append(w)
    s = " ".join(norm_words)
    if strip_punct:
        s = re.sub(r"[.,!?;:\"'`]+", "", s)
        s = re.sub(r"\s+", " ", s).strip()
    return s


def grade_question(question: dict, game_type: str, student_answer: str) -> bool:
    extra = json.loads(question.get("extra_data_json") or "{}")
    correct = (question.get("correct_answer") or "").strip()
    ans = (student_answer or "").strip()
    if not ans:
        return False

    if game_type == "mcq":
        # Match option letter (A/B/C/D) OR exact option text
        if ans.upper() == correct.upper():
            return True
        opts = extra.get("options", {})
        correct_text = opts.get(correct.upper(), "")
        return bool(correct_text and normalize_en(ans) == normalize_en(correct_text))

    if game_type in ("word_form", "cloze"):
        return normalize_en(ans) == normalize_en(correct)

    if game_type == "verb_form":
        # Support 2-blank answers separated by " ... " or "|" or "/"
        if "..." in correct:
            exp_parts = [normalize_en(p) for p in correct.split("...")]
            got_parts = [normalize_en(p) for p in re.split(r"\s*(?:\.\.\.|\||/|;)\s*", ans)]
            if len(got_parts) == len(exp_parts) and all(g == e for g, e in zip(got_parts, exp_parts)):
                return True
            # Also accept space-joined if 2 single words like "had started"
            if normalize_en(ans) == normalize_en(" ".join(exp_parts)):
                return True
            return False
        return normalize_en(ans) == normalize_en(correct)

    if game_type == "error_fix":
        err_text = extra.get("error_text", "")
        corr_text = extra.get("correction", "")
        full_fixed = extra.get("full_corrected", "")
        # Accept JSON {"selected": "...", "correction": "..."} OR "wrong -> right" OR full fixed sentence
        try:
            parsed = json.loads(ans)
            if isinstance(parsed, dict):
                sel = normalize_en(parsed.get("selected", ""))
                rep = normalize_en(parsed.get("correction", ""))
                full_try = normalize_en(parsed.get("full_sentence", ""))
                if full_try and full_fixed and full_try == normalize_en(full_fixed):
                    return True
                if err_text and corr_text:
                    if sel == normalize_en(err_text) and rep == normalize_en(corr_text):
                        return True
                    # Also allow if substituting selected -> correction yields exact full_fixed!
                    if full_fixed and parsed.get("selected") and parsed.get("correction"):
                        prompt_str = question.get("prompt", "")
                        candidate = re.sub(
                            re.escape(parsed["selected"].strip()),
                            parsed["correction"].strip(),
                            prompt_str,
                            count=1,
                            flags=re.I,
                        )
                        if normalize_en(candidate) == normalize_en(full_fixed):
                            return True
                return False
        except Exception:
            pass

        if full_fixed and normalize_en(ans) == normalize_en(full_fixed):
            return True
        if "->" in ans or "→" in ans:
            parts = re.split(r"->|→", ans, maxsplit=1)
            if len(parts) == 2 and err_text and corr_text:
                return normalize_en(parts[0]) == normalize_en(err_text) and normalize_en(parts[1]) == normalize_en(corr_text)
        return normalize_en(ans) == normalize_en(correct)

    if game_type == "reorder":
        return normalize_en(ans) == normalize_en(correct)

    if game_type == "rewrite":
        keyword = (extra.get("keyword") or "").strip().lower()
        accepted = extra.get("accepted_answers") or [correct]
        if correct not in accepted:
            accepted = [correct] + list(accepted)
        norm_ans = normalize_en(ans)
        for acc in accepted:
            if norm_ans == normalize_en(acc):
                return True
        # Check keyword requirement for fuzzy/equivalent matching (e.g. punctuation/comma differences already handled by normalize_en)
        return False

    return normalize_en(ans) == normalize_en(correct)


def xp_to_level(xp: int) -> int:
    # Friendly progression for 12-15yo: Lv 1 (0), Lv 2 (150), Lv 3 (350), Lv 4 (600)...
    lvl = 1
    threshold = 150
    remaining = max(0, xp)
    while remaining >= threshold:
        remaining -= threshold
        lvl += 1
        threshold += 50
    return lvl


def seconds_since(iso_str: str) -> int:
    if not iso_str:
        return 999999
    try:
        dt = datetime.strptime(iso_str[:19], "%Y-%m-%d %H:%M:%S").replace(tzinfo=timezone.utc)
        return max(0, int((datetime.now(timezone.utc) - dt).total_seconds()))
    except Exception:
        return 999999


# ---------------------------------------------------------------------------
# Static Frontend Entry
# ---------------------------------------------------------------------------

@app.route("/")
def index():
    return send_from_directory("static", "index.html")


@app.route("/api/health")
def api_health():
    with get_db() as db:
        lessons_count = db.fetchone("SELECT COUNT(*) AS c FROM lessons")["c"]
        questions_count = db.fetchone("SELECT COUNT(*) AS c FROM questions")["c"]
        students_count = db.fetchone("SELECT COUNT(*) AS c FROM students")["c"]
    return jsonify({
        "status": "ok",
        "db_engine": "postgresql" if IS_POSTGRES else "sqlite",
        "persistent": IS_POSTGRES,
        "lessons": lessons_count,
        "questions": questions_count,
        "students": students_count,
    })


# ---------------------------------------------------------------------------
# Authentication Endpoints
# ---------------------------------------------------------------------------

@app.route("/api/auth/student/classes")
def get_student_classes():
    with get_db() as db:
        rows = db.fetchall("SELECT DISTINCT class_name FROM students ORDER BY class_name")
    return jsonify({"classes": [r["class_name"] for r in rows if r["class_name"]]})


@app.route("/api/auth/student/login", methods=["POST"])
def student_login():
    body = request.get_json(silent=True) or {}
    full_name = re.sub(r"\s+", " ", (body.get("full_name") or "").strip())
    class_name = re.sub(r"\s+", " ", (body.get("class_name") or "").strip()).upper()
    pin = (body.get("pin") or "").strip()
    avatar = (body.get("avatar") or "🦊").strip() or "🦊"

    if len(full_name) < 2:
        return jsonify({"error": "Vui lòng nhập họ và tên (ít nhất 2 ký tự)."}), 400
    if not class_name:
        return jsonify({"error": "Vui lòng nhập tên lớp (ví dụ: 7A, 8B, 9A)."}), 400

    name_key = f"{full_name.lower()}||{class_name.lower()}"
    now = utcnow_iso()

    with get_db() as db:
        student = db.fetchone("SELECT * FROM students WHERE name_key = ?", (name_key,))
        if student:
            if student["pin"] and pin and student["pin"] != pin:
                return jsonify({"error": "Mã PIN không đúng. Nếu quên mã PIN, hãy nhờ giáo viên hỗ trợ."}), 401
            if student["pin"] and not pin:
                return jsonify({"error": "Tài khoản này có mã PIN bảo vệ. Vui lòng nhập mã PIN 4 số.", "pin_required": True}), 401
            db.execute(
                "UPDATE students SET last_active_at = ?, current_activity = ? WHERE id = ?",
                (now, "Đang ở bản đồ phiêu lưu", student["id"]),
            )
            student = db.fetchone("SELECT * FROM students WHERE id = ?", (student["id"],))
        else:
            sid = db.insert_returning_id(
                """
                INSERT INTO students (
                    full_name, class_name, name_key, pin, avatar,
                    xp, level, streak_days, best_combo, last_active_at, current_activity, created_at
                ) VALUES (?, ?, ?, ?, ?, 0, 1, 1, 0, ?, ?, ?)
                """,
                (full_name, class_name, name_key, pin[:8], avatar, now, "Vừa đăng nhập vào LexiQuest", now),
            )
            student = db.fetchone("SELECT * FROM students WHERE id = ?", (sid,))

    token = _make_token({"role": "student", "id": student["id"], "name": student["full_name"]})
    student_safe = {k: v for k, v in student.items() if k != "pin"}
    student_safe["has_pin"] = bool(student.get("pin"))
    return jsonify({"token": token, "role": "student", "student": student_safe})


@app.route("/api/auth/teacher/login", methods=["POST"])
def teacher_login():
    body = request.get_json(silent=True) or {}
    username = (body.get("username") or "").strip().lower()
    password = body.get("password") or ""

    with get_db() as db:
        teacher = db.fetchone("SELECT * FROM teachers WHERE LOWER(username) = ?", (username,))
    if not teacher or not check_password_hash(teacher["password_hash"], password):
        return jsonify({"error": "Sai tên đăng nhập hoặc mật khẩu giáo viên."}), 401

    token = _make_token({"role": "teacher", "id": teacher["id"], "username": teacher["username"]})
    return jsonify({
        "token": token,
        "role": "teacher",
        "teacher": {
            "id": teacher["id"],
            "username": teacher["username"],
            "display_name": teacher["display_name"],
        },
    })


@app.route("/api/auth/me")
def auth_me():
    payload = _get_auth_payload()
    if not payload:
        return jsonify({"authenticated": False}), 401
    with get_db() as db:
        if payload["role"] == "teacher":
            t = db.fetchone("SELECT id, username, display_name FROM teachers WHERE id = ?", (payload["id"],))
            if not t:
                return jsonify({"authenticated": False}), 401
            return jsonify({"authenticated": True, "role": "teacher", "teacher": t})
        else:
            s = db.fetchone("SELECT * FROM students WHERE id = ?", (payload["id"],))
            if not s:
                return jsonify({"authenticated": False}), 401
            s_safe = {k: v for k, v in s.items() if k != "pin"}
            s_safe["has_pin"] = bool(s.get("pin"))
            return jsonify({"authenticated": True, "role": "student", "student": s_safe})


@app.route("/api/student/heartbeat", methods=["POST"])
@require_student
def student_heartbeat():
    body = request.get_json(silent=True) or {}
    activity = (body.get("activity") or "").strip()[:180]
    now = utcnow_iso()
    with get_db() as db:
        if activity:
            db.execute(
                "UPDATE students SET last_active_at = ?, current_activity = ? WHERE id = ?",
                (now, activity, request.user["id"]),
            )
        else:
            db.execute("UPDATE students SET last_active_at = ? WHERE id = ?", (now, request.user["id"]))
    return jsonify({"ok": True})


@app.route("/api/student/avatar", methods=["POST"])
@require_student
def update_student_avatar():
    body = request.get_json(silent=True) or {}
    avatar = (body.get("avatar") or "🦊").strip()[:8]
    with get_db() as db:
        db.execute("UPDATE students SET avatar = ? WHERE id = ?", (avatar, request.user["id"]))
    return jsonify({"ok": True, "avatar": avatar})


# ---------------------------------------------------------------------------
# Student Lessons, Quests, Boss Fight & Auto-Grading
# ---------------------------------------------------------------------------

@app.route("/api/lessons")
def list_lessons():
    payload = _get_auth_payload()
    is_teacher = bool(payload and payload.get("role") == "teacher")
    student_id = payload["id"] if (payload and payload.get("role") == "student") else None

    with get_db() as db:
        if is_teacher:
            lessons = db.fetchall("SELECT * FROM lessons ORDER BY sort_order ASC, id ASC")
        else:
            lessons = db.fetchall("SELECT * FROM lessons WHERE is_published = 1 ORDER BY sort_order ASC, id ASC")

        result = []
        for l in lessons:
            secs = db.fetchall(
                """
                SELECT s.*, (SELECT COUNT(*) FROM questions q WHERE q.section_id = s.id) AS question_count
                FROM sections s WHERE s.lesson_id = ? ORDER BY s.sort_order ASC, s.id ASC
                """,
                (l["id"],),
            )
            total_q = sum(s["question_count"] for s in secs)
            mastered_q = 0
            theory_read = False

            sec_progress = {}
            if student_id:
                tr = db.fetchone(
                    "SELECT id FROM theory_reads WHERE student_id = ? AND lesson_id = ?",
                    (student_id, l["id"]),
                )
                theory_read = bool(tr)

                # Distinct questions ever answered correctly in this lesson
                m_row = db.fetchone(
                    "SELECT COUNT(DISTINCT question_id) AS c FROM answer_logs WHERE student_id = ? AND lesson_id = ? AND is_correct = 1",
                    (student_id, l["id"]),
                )
                mastered_q = m_row["c"] if m_row else 0

                # Best attempt per section
                best_rows = db.fetchall(
                    """
                    SELECT section_id, MAX(score) AS best_score, MAX(total_questions) AS total_q, COUNT(*) AS plays
                    FROM attempts
                    WHERE student_id = ? AND lesson_id = ? AND section_id IS NOT NULL
                    GROUP BY section_id
                    """,
                    (student_id, l["id"]),
                )
                for br in best_rows:
                    sec_progress[br["section_id"]] = br

            sec_list = []
            for s in secs:
                sp = sec_progress.get(s["id"])
                best_pct = int(round((sp["best_score"] / sp["total_q"]) * 100)) if (sp and sp["total_q"]) else 0
                stars = 3 if best_pct >= 90 else (2 if best_pct >= 70 else (1 if best_pct >= 40 else 0))
                sec_list.append({
                    "id": s["id"],
                    "section_code": s["section_code"],
                    "title_vi": s["title_vi"],
                    "instruction_vi": s["instruction_vi"],
                    "game_type": s["game_type"],
                    "skill_tag": s["skill_tag"],
                    "question_count": s["question_count"],
                    "best_score": sp["best_score"] if sp else 0,
                    "best_pct": best_pct,
                    "stars": stars,
                    "plays": sp["plays"] if sp else 0,
                })

            result.append({
                "id": l["id"],
                "lesson_code": l["lesson_code"],
                "title_en": l["title_en"],
                "title_vi": l["title_vi"],
                "level_tag": l["level_tag"],
                "theme_color": l["theme_color"],
                "is_published": bool(l["is_published"]),
                "total_questions": total_q,
                "mastered_questions": mastered_q,
                "theory_read": theory_read,
                "theory": json.loads(l["theory_json"] or "{}"),
                "sections": sec_list,
            })

    return jsonify({"lessons": result})


@app.route("/api/lessons/<int:lesson_id>/theory-read", methods=["POST"])
@require_student
def mark_theory_read(lesson_id: int):
    now = utcnow_iso()
    xp_awarded = 0
    with get_db() as db:
        lesson = db.fetchone("SELECT id, lesson_code, title_vi FROM lessons WHERE id = ?", (lesson_id,))
        if not lesson:
            return jsonify({"error": "Không tìm thấy bài học."}), 404
        existing = db.fetchone(
            "SELECT id FROM theory_reads WHERE student_id = ? AND lesson_id = ?",
            (request.user["id"], lesson_id),
        )
        if not existing:
            db.execute(
                "INSERT INTO theory_reads (student_id, lesson_id, read_at) VALUES (?, ?, ?)",
                (request.user["id"], lesson_id, now),
            )
            xp_awarded = 25
            s = db.fetchone("SELECT xp FROM students WHERE id = ?", (request.user["id"],))
            new_xp = (s["xp"] if s else 0) + xp_awarded
            db.execute(
                "UPDATE students SET xp = ?, level = ?, last_active_at = ?, current_activity = ? WHERE id = ?",
                (new_xp, xp_to_level(new_xp), now, f"Đã đọc Bí kíp {lesson['lesson_code']}: {lesson['title_vi']}", request.user["id"]),
            )
        else:
            db.execute(
                "UPDATE students SET last_active_at = ?, current_activity = ? WHERE id = ?",
                (now, f"Đang ôn Bí kíp {lesson['lesson_code']}: {lesson['title_vi']}", request.user["id"]),
            )
        student = db.fetchone("SELECT xp, level FROM students WHERE id = ?", (request.user["id"],))
    return jsonify({"ok": True, "xp_awarded": xp_awarded, "xp": student["xp"], "level": student["level"]})


@app.route("/api/sections/<int:section_id>/play")
@require_student
def play_section(section_id: int):
    with get_db() as db:
        sec = db.fetchone(
            """
            SELECT s.*, l.lesson_code, l.title_vi AS lesson_title_vi, l.title_en AS lesson_title_en, l.theme_color
            FROM sections s JOIN lessons l ON l.id = s.lesson_id
            WHERE s.id = ?
            """,
            (section_id,),
        )
        if not sec:
            return jsonify({"error": "Không tìm thấy chặng luyện tập."}), 404
        qs = db.fetchall(
            "SELECT id, q_number, prompt, extra_data_json FROM questions WHERE section_id = ? ORDER BY sort_order ASC, q_number ASC",
            (section_id,),
        )
        db.execute(
            "UPDATE students SET last_active_at = ?, current_activity = ? WHERE id = ?",
            (utcnow_iso(), f"Đang chơi {sec['lesson_code']} • Phần {sec['section_code']}: {sec['title_vi']}", request.user["id"]),
        )

    safe_qs = []
    for q in qs:
        ed = json.loads(q["extra_data_json"] or "{}")
        # Hide error_fix & rewrite answers from client payload before submission
        client_ed = {k: v for k, v in ed.items() if k not in ("error_text", "correction", "full_corrected", "accepted_answers")}
        safe_qs.append({
            "id": q["id"],
            "q_number": q["q_number"],
            "prompt": q["prompt"],
            "extra_data": client_ed,
            "game_type": sec["game_type"],
            "skill_tag": sec["skill_tag"],
        })

    return jsonify({
        "mode": "quest",
        "lesson_id": sec["lesson_id"],
        "lesson_code": sec["lesson_code"],
        "lesson_title_vi": sec["lesson_title_vi"],
        "theme_color": sec["theme_color"],
        "section": {
            "id": sec["id"],
            "section_code": sec["section_code"],
            "title_vi": sec["title_vi"],
            "instruction_vi": sec["instruction_vi"],
            "game_type": sec["game_type"],
            "skill_tag": sec["skill_tag"],
            "passage_title": sec["passage_title"],
            "passage_text": sec["passage_text"],
            "word_bank": json.loads(sec["word_bank_json"] or "[]"),
        },
        "questions": safe_qs,
    })


@app.route("/api/lessons/<int:lesson_id>/boss")
@require_student
def play_boss(lesson_id: int):
    with get_db() as db:
        lesson = db.fetchone("SELECT * FROM lessons WHERE id = ?", (lesson_id,))
        if not lesson:
            return jsonify({"error": "Không tìm thấy bài học."}), 404
        # Grab non-cloze questions (since cloze requires the whole passage) for fast-paced Boss Battle!
        rows = db.fetchall(
            """
            SELECT q.id, q.q_number, q.prompt, q.extra_data_json, q.section_id,
                   s.game_type, s.skill_tag, s.section_code, s.title_vi AS section_title
            FROM questions q
            JOIN sections s ON s.id = q.section_id
            WHERE q.lesson_id = ? AND s.game_type != 'cloze'
            """,
            (lesson_id,),
        )
        db.execute(
            "UPDATE students SET last_active_at = ?, current_activity = ? WHERE id = ?",
            (utcnow_iso(), f"Đang Đấu Boss Tổng hợp • {lesson['lesson_code']}: {lesson['title_vi']}", request.user["id"]),
        )

    random.shuffle(rows)
    picked = rows[:15]
    safe_qs = []
    for q in picked:
        ed = json.loads(q["extra_data_json"] or "{}")
        client_ed = {k: v for k, v in ed.items() if k not in ("error_text", "correction", "full_corrected", "accepted_answers")}
        safe_qs.append({
            "id": q["id"],
            "section_id": q["section_id"],
            "section_code": q["section_code"],
            "section_title": q["section_title"],
            "q_number": q["q_number"],
            "prompt": q["prompt"],
            "extra_data": client_ed,
            "game_type": q["game_type"],
            "skill_tag": q["skill_tag"],
        })

    return jsonify({
        "mode": "boss",
        "lesson_id": lesson["id"],
        "lesson_code": lesson["lesson_code"],
        "lesson_title_vi": lesson["title_vi"],
        "theme_color": lesson["theme_color"],
        "section": {
            "id": None,
            "section_code": "BOSS",
            "title_vi": f"Đấu Boss Tổng hợp — {lesson['lesson_code']}",
            "instruction_vi": "15 câu hỏi ngẫu nhiên tổng hợp kiến thức cả bài! Giữ chuỗi Combo để nhận x2 XP!",
            "game_type": "mixed",
            "skill_tag": "Tổng hợp",
        },
        "questions": safe_qs,
    })


@app.route("/api/student/mistakes-quest")
@require_student
def play_mistakes_quest():
    with get_db() as db:
        # Find questions whose LATEST attempt by this student was wrong (or most missed)
        rows = db.fetchall(
            """
            SELECT q.id, q.lesson_id, q.section_id, q.q_number, q.prompt, q.extra_data_json,
                   s.game_type, s.skill_tag, s.section_code, s.title_vi AS section_title,
                   l.lesson_code, l.title_vi AS lesson_title_vi,
                   SUM(CASE WHEN al.is_correct = 0 THEN 1 ELSE 0 END) AS wrong_count,
                   MAX(al.id) AS last_log_id
            FROM answer_logs al
            JOIN questions q ON q.id = al.question_id
            JOIN sections s ON s.id = q.section_id
            JOIN lessons l ON l.id = q.lesson_id
            WHERE al.student_id = ? AND s.game_type != 'cloze'
            GROUP BY q.id, q.lesson_id, q.section_id, q.q_number, q.prompt, q.extra_data_json,
                     s.game_type, s.skill_tag, s.section_code, s.title_vi, l.lesson_code, l.title_vi
            HAVING SUM(CASE WHEN al.is_correct = 0 THEN 1 ELSE 0 END) > 0
            ORDER BY wrong_count DESC, last_log_id DESC
            LIMIT 15
            """,
            (request.user["id"],),
        )
        db.execute(
            "UPDATE students SET last_active_at = ?, current_activity = ? WHERE id = ?",
            (utcnow_iso(), "Đang luyện Kho lỗi sai (Phục thù lỗi sai)", request.user["id"]),
        )

    safe_qs = []
    for q in rows:
        ed = json.loads(q["extra_data_json"] or "{}")
        client_ed = {k: v for k, v in ed.items() if k not in ("error_text", "correction", "full_corrected", "accepted_answers")}
        safe_qs.append({
            "id": q["id"],
            "lesson_id": q["lesson_id"],
            "lesson_code": q["lesson_code"],
            "section_id": q["section_id"],
            "section_code": q["section_code"],
            "section_title": q["section_title"],
            "q_number": q["q_number"],
            "prompt": q["prompt"],
            "extra_data": client_ed,
            "game_type": q["game_type"],
            "skill_tag": q["skill_tag"],
            "wrong_count": q["wrong_count"],
        })

    return jsonify({
        "mode": "review_mistakes",
        "lesson_id": rows[0]["lesson_id"] if rows else None,
        "lesson_code": "MISTAKE VAULT",
        "lesson_title_vi": "Phục thù Lỗi sai",
        "theme_color": "#be123c",
        "section": {
            "id": None,
            "section_code": "REV",
            "title_vi": "Kho Lỗi Sai Cần Khắc Phục",
            "instruction_vi": "Chinh phục lại những câu bạn từng làm nhầm để xóa điểm yếu!",
            "game_type": "mixed",
            "skill_tag": "Ôn lỗi sai",
        },
        "questions": safe_qs,
    })


@app.route("/api/play/check", methods=["POST"])
@require_student
def check_answer():
    body = request.get_json(silent=True) or {}
    question_id = body.get("question_id")
    student_answer = body.get("answer", "")
    time_spent_ms = int(body.get("time_spent_ms") or 0)
    combo = int(body.get("combo") or 0)
    activity_label = (body.get("activity_label") or "").strip()[:180]

    with get_db() as db:
        row = db.fetchone(
            """
            SELECT q.*, s.game_type, s.skill_tag, s.section_code, s.title_vi AS section_title,
                   l.lesson_code
            FROM questions q
            JOIN sections s ON s.id = q.section_id
            JOIN lessons l ON l.id = q.lesson_id
            WHERE q.id = ?
            """,
            (question_id,),
        )
        if not row:
            return jsonify({"error": "Không tìm thấy câu hỏi."}), 404

        is_correct = grade_question(row, row["game_type"], student_answer)
        extra = json.loads(row["extra_data_json"] or "{}")

        # Format human-readable answer for logs
        display_student_ans = student_answer
        if row["game_type"] == "error_fix":
            try:
                p = json.loads(student_answer)
                if isinstance(p, dict):
                    if p.get("full_sentence"):
                        display_student_ans = p["full_sentence"]
                    else:
                        display_student_ans = f"{p.get('selected', '')} -> {p.get('correction', '')}".strip()
            except Exception:
                pass

        now = utcnow_iso()
        log_id = db.insert_returning_id(
            """
            INSERT INTO answer_logs (
                attempt_id, student_id, lesson_id, section_id, question_id,
                skill_tag, student_answer, is_correct, time_spent_ms, created_at
            ) VALUES (NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                request.user["id"],
                row["lesson_id"],
                row["section_id"],
                row["id"],
                row["skill_tag"],
                str(display_student_ans)[:500],
                1 if is_correct else 0,
                time_spent_ms,
                now,
            ),
        )

        # Update live activity immediately so teacher sees what question student is doing right now
        act = activity_label or f"Đang làm {row['lesson_code']} • Phần {row['section_code']} (Câu {row['q_number']})"
        db.execute(
            "UPDATE students SET last_active_at = ?, current_activity = ? WHERE id = ?",
            (now, act, request.user["id"]),
        )

    xp_delta = 0
    if is_correct:
        multiplier = 2.0 if combo >= 5 else (1.5 if combo >= 3 else 1.0)
        xp_delta = int(round(10 * multiplier))

    correct_display = row["correct_answer"]
    if row["game_type"] == "mcq":
        opts = extra.get("options", {})
        opt_txt = opts.get(row["correct_answer"].upper(), "")
        if opt_txt:
            correct_display = f"{row['correct_answer'].upper()}. {opt_txt}"

    return jsonify({
        "log_id": log_id,
        "is_correct": is_correct,
        "correct_answer": correct_display,
        "raw_correct_answer": row["correct_answer"],
        "full_corrected": extra.get("full_corrected", ""),
        "error_text": extra.get("error_text", ""),
        "correction": extra.get("correction", ""),
        "explanation": row["explanation"],
        "xp_delta": xp_delta,
    })


@app.route("/api/play/complete", methods=["POST"])
@require_student
def complete_quest():
    body = request.get_json(silent=True) or {}
    lesson_id = body.get("lesson_id")
    section_id = body.get("section_id")
    mode = body.get("mode") or "quest"
    score = int(body.get("score") or 0)
    total_questions = max(1, int(body.get("total_questions") or 1))
    xp_earned = int(body.get("xp_earned") or 0)
    max_combo = int(body.get("max_combo") or 0)
    duration_seconds = int(body.get("duration_seconds") or 0)
    log_ids = body.get("log_ids") or []

    pct = int(round((score / total_questions) * 100))
    stars = 3 if pct >= 90 else (2 if pct >= 70 else (1 if pct >= 40 else 0))
    # Completion bonus XP
    bonus_xp = 30 if stars == 3 else (20 if stars == 2 else (10 if stars == 1 else 5))
    total_xp_earned = xp_earned + bonus_xp
    now = utcnow_iso()

    with get_db() as db:
        # Resolve fallback lesson_id for review_mistakes if needed
        if not lesson_id:
            first_l = db.fetchone("SELECT id FROM lessons ORDER BY id ASC LIMIT 1")
            lesson_id = first_l["id"] if first_l else None

        attempt_id = None
        if lesson_id:
            attempt_id = db.insert_returning_id(
                """
                INSERT INTO attempts (
                    student_id, lesson_id, section_id, mode, score,
                    total_questions, xp_earned, max_combo, duration_seconds, completed_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    request.user["id"],
                    lesson_id,
                    section_id,
                    mode,
                    score,
                    total_questions,
                    total_xp_earned,
                    max_combo,
                    duration_seconds,
                    now,
                ),
            )
            if log_ids:
                for lid in log_ids:
                    if isinstance(lid, int):
                        db.execute(
                            "UPDATE answer_logs SET attempt_id = ? WHERE id = ? AND student_id = ?",
                            (attempt_id, lid, request.user["id"]),
                        )

        student = db.fetchone("SELECT xp, level, best_combo FROM students WHERE id = ?", (request.user["id"],))
        old_level = student["level"]
        new_xp = student["xp"] + total_xp_earned
        new_level = xp_to_level(new_xp)
        new_best_combo = max(student["best_combo"] or 0, max_combo)

        db.execute(
            """
            UPDATE students
            SET xp = ?, level = ?, best_combo = ?, last_active_at = ?, current_activity = ?
            WHERE id = ?
            """,
            (new_xp, new_level, new_best_combo, now, f"Vừa hoàn thành chặng ({score}/{total_questions} đúng)", request.user["id"]),
        )

    return jsonify({
        "ok": True,
        "attempt_id": attempt_id,
        "score": score,
        "total_questions": total_questions,
        "pct": pct,
        "stars": stars,
        "xp_earned": total_xp_earned,
        "bonus_xp": bonus_xp,
        "new_xp": new_xp,
        "new_level": new_level,
        "leveled_up": new_level > old_level,
    })


@app.route("/api/leaderboard")
def get_leaderboard():
    class_filter = (request.args.get("class_name") or "").strip().upper()
    with get_db() as db:
        if class_filter:
            rows = db.fetchall(
                """
                SELECT s.id, s.full_name, s.class_name, s.avatar, s.xp, s.level, s.best_combo,
                       COUNT(al.id) AS total_ans,
                       SUM(CASE WHEN al.is_correct = 1 THEN 1 ELSE 0 END) AS correct_ans
                FROM students s
                LEFT JOIN answer_logs al ON al.student_id = s.id
                WHERE UPPER(s.class_name) = ?
                GROUP BY s.id, s.full_name, s.class_name, s.avatar, s.xp, s.level, s.best_combo
                ORDER BY s.xp DESC, correct_ans DESC
                LIMIT 30
                """,
                (class_filter,),
            )
        else:
            rows = db.fetchall(
                """
                SELECT s.id, s.full_name, s.class_name, s.avatar, s.xp, s.level, s.best_combo,
                       COUNT(al.id) AS total_ans,
                       SUM(CASE WHEN al.is_correct = 1 THEN 1 ELSE 0 END) AS correct_ans
                FROM students s
                LEFT JOIN answer_logs al ON al.student_id = s.id
                GROUP BY s.id, s.full_name, s.class_name, s.avatar, s.xp, s.level, s.best_combo
                ORDER BY s.xp DESC, correct_ans DESC
                LIMIT 30
                """
            )
    board = []
    for idx, r in enumerate(rows):
        tot = r["total_ans"] or 0
        corr = r["correct_ans"] or 0
        board.append({
            "rank": idx + 1,
            "id": r["id"],
            "full_name": r["full_name"],
            "class_name": r["class_name"],
            "avatar": r["avatar"],
            "xp": r["xp"],
            "level": r["level"],
            "best_combo": r["best_combo"],
            "accuracy": int(round((corr / tot) * 100)) if tot else 0,
            "total_answered": tot,
        })
    return jsonify({"leaderboard": board})


@app.route("/api/student/profile")
@require_student
def student_profile():
    sid = request.user["id"]
    with get_db() as db:
        student = db.fetchone("SELECT id, full_name, class_name, avatar, xp, level, best_combo, streak_days FROM students WHERE id = ?", (sid,))
        skills = db.fetchall(
            """
            SELECT skill_tag,
                   COUNT(*) AS total,
                   SUM(CASE WHEN is_correct = 1 THEN 1 ELSE 0 END) AS correct
            FROM answer_logs
            WHERE student_id = ?
            GROUP BY skill_tag
            """,
            (sid,),
        )
        mistakes_row = db.fetchone(
            """
            SELECT COUNT(DISTINCT question_id) AS c
            FROM answer_logs
            WHERE student_id = ? AND is_correct = 0
            """,
            (sid,),
        )
        attempts = db.fetchall(
            """
            SELECT a.*, l.lesson_code, l.title_vi AS lesson_title, s.section_code, s.title_vi AS section_title
            FROM attempts a
            JOIN lessons l ON l.id = a.lesson_id
            LEFT JOIN sections s ON s.id = a.section_id
            WHERE a.student_id = ?
            ORDER BY a.id DESC
            LIMIT 15
            """,
            (sid,),
        )

    skill_stats = []
    total_all = 0
    correct_all = 0
    for sk in skills:
        tot = sk["total"] or 0
        corr = sk["correct"] or 0
        total_all += tot
        correct_all += corr
        skill_stats.append({
            "skill_tag": sk["skill_tag"],
            "total": tot,
            "correct": corr,
            "accuracy": int(round((corr / tot) * 100)) if tot else 0,
        })
    skill_stats.sort(key=lambda x: x["accuracy"])

    return jsonify({
        "student": student,
        "overall_accuracy": int(round((correct_all / total_all) * 100)) if total_all else 0,
        "total_answered": total_all,
        "mistakes_count": mistakes_row["c"] if mistakes_row else 0,
        "skills": skill_stats,
        "recent_attempts": attempts,
    })


# ---------------------------------------------------------------------------
# Teacher Analytics & Live Student Monitoring Endpoints
# ---------------------------------------------------------------------------

@app.route("/api/teacher/overview")
@require_teacher
def teacher_overview():
    with get_db() as db:
        students = db.fetchall(
            """
            SELECT s.*,
                   COUNT(al.id) AS total_ans,
                   SUM(CASE WHEN al.is_correct = 1 THEN 1 ELSE 0 END) AS correct_ans
            FROM students s
            LEFT JOIN answer_logs al ON al.student_id = s.id
            GROUP BY s.id
            ORDER BY s.last_active_at DESC
            """
        )
        total_attempts = db.fetchone("SELECT COUNT(*) AS c FROM attempts")["c"]
        total_lessons = db.fetchone("SELECT COUNT(*) AS c FROM lessons")["c"]
        total_questions = db.fetchone("SELECT COUNT(*) AS c FROM questions")["c"]
        class_skills = db.fetchall(
            """
            SELECT skill_tag,
                   COUNT(*) AS total,
                   SUM(CASE WHEN is_correct = 1 THEN 1 ELSE 0 END) AS correct
            FROM answer_logs
            GROUP BY skill_tag
            """
        )
        recent_mistakes = db.fetchall(
            """
            SELECT al.id, al.student_id, s.full_name, s.class_name, s.avatar,
                   l.lesson_code, sec.section_code, sec.title_vi AS section_title,
                   q.q_number, q.prompt, q.correct_answer, q.explanation,
                   al.student_answer, al.skill_tag, al.created_at
            FROM answer_logs al
            JOIN students s ON s.id = al.student_id
            JOIN questions q ON q.id = al.question_id
            JOIN lessons l ON l.id = al.lesson_id
            LEFT JOIN sections sec ON sec.id = al.section_id
            WHERE al.is_correct = 0
            ORDER BY al.id DESC
            LIMIT 25
            """
        )

    online_count = 0
    total_ans_all = 0
    correct_ans_all = 0
    live_feed = []
    for st in students:
        secs = seconds_since(st.get("last_active_at"))
        status = "online" if secs <= 180 else ("recent" if secs <= 1800 else "offline")
        if status == "online":
            online_count += 1
        tot = st["total_ans"] or 0
        corr = st["correct_ans"] or 0
        total_ans_all += tot
        correct_ans_all += corr
        live_feed.append({
            "id": st["id"],
            "full_name": st["full_name"],
            "class_name": st["class_name"],
            "avatar": st["avatar"],
            "xp": st["xp"],
            "level": st["level"],
            "status": status,
            "seconds_ago": secs,
            "last_active_at": st["last_active_at"],
            "current_activity": st["current_activity"] or "Chưa có hoạt động",
            "total_answered": tot,
            "accuracy": int(round((corr / tot) * 100)) if tot else 0,
        })

    skill_summary = []
    for sk in class_skills:
        tot = sk["total"] or 0
        corr = sk["correct"] or 0
        skill_summary.append({
            "skill_tag": sk["skill_tag"],
            "total": tot,
            "correct": corr,
            "wrong": tot - corr,
            "accuracy": int(round((corr / tot) * 100)) if tot else 0,
        })
    skill_summary.sort(key=lambda x: x["accuracy"])

    return jsonify({
        "kpi": {
            "total_students": len(students),
            "online_now": online_count,
            "total_attempts": total_attempts,
            "total_lessons": total_lessons,
            "total_questions": total_questions,
            "class_accuracy": int(round((correct_ans_all / total_ans_all) * 100)) if total_ans_all else 0,
            "weakest_skill": skill_summary[0]["skill_tag"] if skill_summary else "Chưa có dữ liệu",
            "db_engine": "Neon PostgreSQL (Cố định)" if IS_POSTGRES else "SQLite Local",
        },
        "live_feed": live_feed,
        "skill_summary": skill_summary,
        "recent_mistakes": recent_mistakes,
    })


@app.route("/api/teacher/students")
@require_teacher
def teacher_students_list():
    class_filter = (request.args.get("class_name") or "").strip().upper()
    q_search = (request.args.get("q") or "").strip().lower()

    with get_db() as db:
        students = db.fetchall("SELECT * FROM students ORDER BY last_active_at DESC")
        all_skill_logs = db.fetchall(
            """
            SELECT student_id, skill_tag,
                   COUNT(*) AS total,
                   SUM(CASE WHEN is_correct = 1 THEN 1 ELSE 0 END) AS correct
            FROM answer_logs
            GROUP BY student_id, skill_tag
            """
        )
        attempt_counts = db.fetchall(
            "SELECT student_id, COUNT(*) AS c FROM attempts GROUP BY student_id"
        )

    att_map = {r["student_id"]: r["c"] for r in attempt_counts}
    skill_map = {}
    for r in all_skill_logs:
        sid = r["student_id"]
        tot = r["total"] or 0
        corr = r["correct"] or 0
        acc = int(round((corr / tot) * 100)) if tot else 0
        skill_map.setdefault(sid, []).append({
            "skill_tag": r["skill_tag"],
            "total": tot,
            "correct": corr,
            "accuracy": acc,
        })

    out = []
    for st in students:
        if class_filter and st["class_name"].upper() != class_filter:
            continue
        if q_search and q_search not in st["full_name"].lower() and q_search not in st["class_name"].lower():
            continue

        sks = sorted(skill_map.get(st["id"], []), key=lambda x: x["accuracy"])
        tot = sum(x["total"] for x in sks)
        corr = sum(x["correct"] for x in sks)
        weakest = [x for x in sks if x["accuracy"] < 75][:2]
        secs = seconds_since(st.get("last_active_at"))
        status = "online" if secs <= 180 else ("recent" if secs <= 1800 else "offline")

        out.append({
            "id": st["id"],
            "full_name": st["full_name"],
            "class_name": st["class_name"],
            "avatar": st["avatar"],
            "xp": st["xp"],
            "level": st["level"],
            "best_combo": st["best_combo"],
            "status": status,
            "seconds_ago": secs,
            "last_active_at": st["last_active_at"],
            "current_activity": st["current_activity"] or "",
            "total_answered": tot,
            "total_wrong": tot - corr,
            "accuracy": int(round((corr / tot) * 100)) if tot else 0,
            "completed_quests": att_map.get(st["id"], 0),
            "weakest_skills": weakest,
        })

    return jsonify({"students": out})


@app.route("/api/teacher/students/<int:student_id>")
@require_teacher
def teacher_student_detail(student_id: int):
    with get_db() as db:
        st = db.fetchone("SELECT * FROM students WHERE id = ?", (student_id,))
        if not st:
            return jsonify({"error": "Không tìm thấy học sinh."}), 404

        skills = db.fetchall(
            """
            SELECT skill_tag,
                   COUNT(*) AS total,
                   SUM(CASE WHEN is_correct = 1 THEN 1 ELSE 0 END) AS correct
            FROM answer_logs
            WHERE student_id = ?
            GROUP BY skill_tag
            """,
            (student_id,),
        )

        # Detailed wrong answers with full context
        wrong_logs = db.fetchall(
            """
            SELECT al.id, al.lesson_id, l.lesson_code, l.title_vi AS lesson_title,
                   sec.section_code, sec.title_vi AS section_title, sec.game_type,
                   q.id AS question_id, q.q_number, q.prompt, q.correct_answer, q.explanation, q.extra_data_json,
                   al.student_answer, al.skill_tag, al.created_at
            FROM answer_logs al
            JOIN questions q ON q.id = al.question_id
            JOIN lessons l ON l.id = al.lesson_id
            LEFT JOIN sections sec ON sec.id = al.section_id
            WHERE al.student_id = ? AND al.is_correct = 0
            ORDER BY al.id DESC
            LIMIT 200
            """,
            (student_id,),
        )

        # Per-lesson progress
        lesson_prog = db.fetchall(
            """
            SELECT l.id, l.lesson_code, l.title_vi,
                   (SELECT COUNT(*) FROM questions q WHERE q.lesson_id = l.id) AS total_q,
                   COUNT(DISTINCT CASE WHEN al.is_correct = 1 THEN al.question_id END) AS mastered_q,
                   COUNT(al.id) AS total_logs,
                   SUM(CASE WHEN al.is_correct = 1 THEN 1 ELSE 0 END) AS correct_logs
            FROM lessons l
            LEFT JOIN answer_logs al ON al.lesson_id = l.id AND al.student_id = ?
            GROUP BY l.id, l.lesson_code, l.title_vi
            ORDER BY l.sort_order ASC, l.id ASC
            """,
            (student_id,),
        )

        attempts = db.fetchall(
            """
            SELECT a.*, l.lesson_code, l.title_vi AS lesson_title,
                   sec.section_code, sec.title_vi AS section_title
            FROM attempts a
            JOIN lessons l ON l.id = a.lesson_id
            LEFT JOIN sections sec ON sec.id = a.section_id
            WHERE a.student_id = ?
            ORDER BY a.id DESC
            LIMIT 40
            """,
            (student_id,),
        )

    skill_list = []
    tot_all = 0
    corr_all = 0
    for sk in skills:
        tot = sk["total"] or 0
        corr = sk["correct"] or 0
        tot_all += tot
        corr_all += corr
        acc = int(round((corr / tot) * 100)) if tot else 0
        level_label = "Yếu — cần ôn ngay" if acc < 60 else ("Cần luyện thêm" if acc < 80 else "Vững vàng")
        skill_list.append({
            "skill_tag": sk["skill_tag"],
            "total": tot,
            "correct": corr,
            "wrong": tot - corr,
            "accuracy": acc,
            "level_label": level_label,
        })
    skill_list.sort(key=lambda x: x["accuracy"])

    # Format MCQ options cleanly on wrong_logs
    formatted_wrongs = []
    for wl in wrong_logs:
        ed = json.loads(wl.get("extra_data_json") or "{}")
        corr_disp = wl["correct_answer"]
        stu_disp = wl["student_answer"]
        if wl["game_type"] == "mcq":
            opts = ed.get("options", {})
            if corr_disp.upper() in opts:
                corr_disp = f"{corr_disp.upper()}. {opts[corr_disp.upper()]}"
            if stu_disp.upper() in opts:
                stu_disp = f"{stu_disp.upper()}. {opts[stu_disp.upper()]}"
        formatted_wrongs.append({
            "id": wl["id"],
            "lesson_code": wl["lesson_code"],
            "lesson_title": wl["lesson_title"],
            "section_code": wl["section_code"],
            "section_title": wl["section_title"],
            "q_number": wl["q_number"],
            "prompt": wl["prompt"],
            "student_answer": stu_disp,
            "correct_answer": corr_disp,
            "explanation": wl["explanation"],
            "skill_tag": wl["skill_tag"],
            "created_at": wl["created_at"],
        })

    # Generate concise Vietnamese diagnostic summary
    weak_names = [f"{x['skill_tag']} ({x['accuracy']}%)" for x in skill_list if x["accuracy"] < 70]
    strong_names = [f"{x['skill_tag']} ({x['accuracy']}%)" for x in skill_list if x["accuracy"] >= 85]
    if not skill_list:
        diagnosis = "Học sinh chưa có đủ dữ liệu làm bài để phân tích điểm yếu."
    elif weak_names:
        diagnosis = f"Điểm yếu cần ưu tiên củng cố: {', '.join(weak_names[:3])}."
        if strong_names:
            diagnosis += f" Điểm mạnh nổi bật: {', '.join(strong_names[-2:])}."
    else:
        diagnosis = "Học sinh làm bài rất đều và chắc kiến thức ở tất cả các kỹ năng đã luyện!"

    secs = seconds_since(st.get("last_active_at"))
    st_safe = {k: v for k, v in st.items() if k != "pin"}
    st_safe["status"] = "online" if secs <= 180 else ("recent" if secs <= 1800 else "offline")
    st_safe["seconds_ago"] = secs
    st_safe["overall_accuracy"] = int(round((corr_all / tot_all) * 100)) if tot_all else 0
    st_safe["total_answered"] = tot_all
    st_safe["total_wrong"] = tot_all - corr_all

    return jsonify({
        "student": st_safe,
        "diagnosis": diagnosis,
        "skills": skill_list,
        "wrong_logs": formatted_wrongs,
        "lesson_progress": lesson_prog,
        "attempts": attempts,
    })


@app.route("/api/teacher/students/<int:student_id>", methods=["DELETE"])
@require_teacher
def teacher_delete_student(student_id: int):
    with get_db() as db:
        db.execute("DELETE FROM students WHERE id = ?", (student_id,))
    return jsonify({"ok": True})


def _ascii_slug(text: str) -> str:
    s = (text or "").replace("đ", "d").replace("Đ", "D")
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode("ascii")
    s = re.sub(r"[^A-Za-z0-9]+", "_", s).strip("_")
    return s or "hocsinh"


@app.route("/api/teacher/students/<int:student_id>/export")
@require_teacher
def teacher_export_student_csv(student_id: int):
    with get_db() as db:
        st = db.fetchone("SELECT full_name, class_name, xp, level FROM students WHERE id = ?", (student_id,))
        if not st:
            return jsonify({"error": "Không tìm thấy học sinh."}), 404
        skill_rows = db.fetchall(
            """
            SELECT skill_tag,
                   COUNT(*) AS total,
                   SUM(CASE WHEN is_correct = 1 THEN 1 ELSE 0 END) AS correct
            FROM answer_logs
            WHERE student_id = ?
            GROUP BY skill_tag
            """,
            (student_id,),
        )
        rows = db.fetchall(
            """
            SELECT l.lesson_code, l.title_vi AS lesson_title, sec.section_code, sec.game_type,
                   al.skill_tag, q.q_number, q.prompt, q.extra_data_json,
                   al.student_answer, q.correct_answer, q.explanation,
                   CASE WHEN al.is_correct = 1 THEN 'Đúng' ELSE 'Sai' END AS result,
                   al.created_at
            FROM answer_logs al
            JOIN questions q ON q.id = al.question_id
            JOIN lessons l ON l.id = al.lesson_id
            LEFT JOIN sections sec ON sec.id = al.section_id
            WHERE al.student_id = ?
            ORDER BY al.id DESC
            """,
            (student_id,),
        )

    buf = io.StringIO()
    buf.write("\ufeff")  # UTF-8 BOM so Microsoft Excel displays Vietnamese perfectly
    writer = csv.writer(buf)

    # Summary header
    total_all = len(rows)
    correct_all = sum(1 for r in rows if r["result"] == "Đúng")
    acc_all = int(round((correct_all / total_all) * 100)) if total_all else 0

    writer.writerow(["BÁO CÁO CHI TIẾT HỌC TẬP & ĐIỂM YẾU - LEXIQUEST"])
    writer.writerow(["Học sinh", st["full_name"], "Lớp", st["class_name"], "Level / XP", f"Lv.{st['level']} ({st['xp']} XP)", "Chính xác", f"{acc_all}% ({correct_all}/{total_all} câu)"])
    writer.writerow([])

    # Skill weakness breakdown table
    writer.writerow(["TỔNG HỢP THEO KỸ NĂNG (XẾP TỪ YẾU NHẤT)"])
    writer.writerow(["Kỹ năng", "Tổng lượt", "Đúng", "Sai", "Tỉ lệ đúng (%)", "Đánh giá"])
    skill_stats = []
    for sk in skill_rows:
        tot = sk["total"] or 0
        corr = sk["correct"] or 0
        acc = int(round((corr / tot) * 100)) if tot else 0
        label = "Yếu - cần ôn ngay" if acc < 60 else ("Cần luyện thêm" if acc < 80 else "Vững vàng")
        skill_stats.append((acc, sk["skill_tag"], tot, corr, tot - corr, label))
    skill_stats.sort(key=lambda x: x[0])
    for acc, tag, tot, corr, wrg, label in skill_stats:
        writer.writerow([tag, tot, corr, wrg, f"{acc}%", label])

    writer.writerow([])
    writer.writerow(["CHI TIẾT TỪNG CÂU ĐÃ LÀM"])
    writer.writerow(["Bài", "Phần", "Kỹ năng", "Câu", "Đề bài", "Học sinh trả lời", "Đáp án đúng", "Giải thích / Căn cứ", "Kết quả", "Thời gian (UTC)"])

    for r in rows:
        ed = json.loads(r.get("extra_data_json") or "{}")
        stu_disp = r["student_answer"] or "(bỏ trống)"
        corr_disp = r["correct_answer"] or ""
        if r.get("game_type") == "mcq":
            opts = ed.get("options", {})
            if corr_disp.upper() in opts:
                corr_disp = f"{corr_disp.upper()}. {opts[corr_disp.upper()]}"
            if stu_disp.upper() in opts:
                stu_disp = f"{stu_disp.upper()}. {opts[stu_disp.upper()]}"
        writer.writerow([
            f"{r['lesson_code']} - {r['lesson_title']}",
            r["section_code"] or "",
            r["skill_tag"] or "",
            r["q_number"],
            r["prompt"] or "",
            stu_disp,
            corr_disp,
            r["explanation"] or "",
            r["result"],
            r["created_at"] or "",
        ])

    ascii_filename = f"baocao_{_ascii_slug(st['class_name'])}_{_ascii_slug(st['full_name'])}.csv"
    utf8_filename = f"BaoCao_{st['class_name']}_{st['full_name'].replace(' ', '_')}.csv"
    disposition = f'attachment; filename="{ascii_filename}"; filename*=UTF-8\'\'{quote(utf8_filename)}'

    return Response(
        buf.getvalue().encode("utf-8"),
        mimetype="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": disposition,
            "Cache-Control": "no-store",
        },
    )


# ---------------------------------------------------------------------------
# Teacher Upload, Auto-Split & Permanent Lesson/Question CRUD
# ---------------------------------------------------------------------------

@app.route("/api/teacher/upload/parse", methods=["POST"])
@require_teacher
def teacher_upload_parse():
    exam_text = ""
    answer_text = ""
    default_title = "Bài học mới"
    default_level = "A2–B1"

    if request.content_type and "multipart/form-data" in request.content_type:
        default_title = (request.form.get("default_title") or "Bài học mới").strip()
        default_level = (request.form.get("default_level") or "A2–B1").strip()
        exam_file = request.files.get("exam_file")
        answer_file = request.files.get("answer_file")
        if exam_file and exam_file.filename:
            exam_text = extract_text_from_file(exam_file.read(), exam_file.filename)
        elif request.form.get("exam_text"):
            exam_text = request.form.get("exam_text")
        if answer_file and answer_file.filename:
            answer_text = extract_text_from_file(answer_file.read(), answer_file.filename)
        elif request.form.get("answer_text"):
            answer_text = request.form.get("answer_text")
    else:
        body = request.get_json(silent=True) or {}
        exam_text = body.get("exam_text") or ""
        answer_text = body.get("answer_text") or ""
        default_title = body.get("default_title") or "Bài học mới"
        default_level = body.get("default_level") or "A2–B1"

    if not exam_text.strip():
        return jsonify({"error": "Vui lòng chọn file đề (.pdf, .docx, .txt) hoặc dán nội dung đề bài."}), 400

    try:
        lessons = parse_exam_and_answers(exam_text, answer_text, default_title, default_level)
    except Exception as e:
        return jsonify({"error": f"Không thể phân tích file: {str(e)}"}), 400

    total_q = sum(len(s["questions"]) for l in lessons for s in l["sections"])
    return jsonify({
        "ok": True,
        "lessons": lessons,
        "summary": {
            "lesson_count": len(lessons),
            "section_count": sum(len(l["sections"]) for l in lessons),
            "question_count": total_q,
        },
    })


@app.route("/api/teacher/lessons/import", methods=["POST"])
@require_teacher
def teacher_import_lessons():
    body = request.get_json(silent=True) or {}
    lessons_data = body.get("lessons") or []
    if not lessons_data:
        return jsonify({"error": "Không có dữ liệu bài học để lưu."}), 400

    now = utcnow_iso()
    created_ids = []
    with get_db() as db:
        max_order_row = db.fetchone("SELECT COALESCE(MAX(sort_order), 0) AS m FROM lessons")
        next_order = (max_order_row["m"] if max_order_row else 0) + 1

        for ldata in lessons_data:
            lid = db.insert_returning_id(
                """
                INSERT INTO lessons (
                    lesson_code, title_en, title_vi, level_tag, theme_color,
                    theory_json, sort_order, is_published, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
                """,
                (
                    (ldata.get("lesson_code") or f"LESSON {next_order:02d}").strip(),
                    (ldata.get("title_en") or "New Lesson").strip(),
                    (ldata.get("title_vi") or ldata.get("title_en") or "Bài học mới").strip(),
                    (ldata.get("level_tag") or "A2–B1").strip(),
                    (ldata.get("theme_color") or "#0f766e").strip(),
                    json.dumps(ldata.get("theory") or {}, ensure_ascii=False),
                    next_order,
                    now,
                    now,
                ),
            )
            next_order += 1
            created_ids.append(lid)

            for s_idx, sec in enumerate(ldata.get("sections") or []):
                sid = db.insert_returning_id(
                    """
                    INSERT INTO sections (
                        lesson_id, section_code, title_vi, instruction_vi,
                        game_type, skill_tag, passage_title, passage_text,
                        word_bank_json, sort_order
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        lid,
                        (sec.get("section_code") or chr(ord("A") + s_idx)).strip(),
                        (sec.get("title_vi") or f"Phần {s_idx + 1}").strip(),
                        (sec.get("instruction_vi") or "").strip(),
                        (sec.get("game_type") or "mcq").strip(),
                        (sec.get("skill_tag") or sec.get("title_vi") or "Tổng hợp").strip(),
                        (sec.get("passage_title") or "").strip(),
                        (sec.get("passage_text") or "").strip(),
                        json.dumps(sec.get("word_bank") or [], ensure_ascii=False),
                        s_idx + 1,
                    ),
                )
                for q_idx, q in enumerate(sec.get("questions") or []):
                    db.execute(
                        """
                        INSERT INTO questions (
                            section_id, lesson_id, q_number, prompt,
                            extra_data_json, correct_answer, explanation, sort_order
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            sid,
                            lid,
                            int(q.get("q_number") or (q_idx + 1)),
                            (q.get("prompt") or "").strip(),
                            json.dumps(q.get("extra_data") or {}, ensure_ascii=False),
                            (q.get("correct_answer") or "").strip(),
                            (q.get("explanation") or "").strip(),
                            q_idx + 1,
                        ),
                    )

    return jsonify({"ok": True, "created_lesson_ids": created_ids})


@app.route("/api/teacher/lessons/<int:lesson_id>/full")
@require_teacher
def teacher_get_lesson_full(lesson_id: int):
    with get_db() as db:
        lesson = db.fetchone("SELECT * FROM lessons WHERE id = ?", (lesson_id,))
        if not lesson:
            return jsonify({"error": "Không tìm thấy bài học."}), 404
        secs = db.fetchall("SELECT * FROM sections WHERE lesson_id = ? ORDER BY sort_order ASC, id ASC", (lesson_id,))
        sec_out = []
        for s in secs:
            qs = db.fetchall(
                "SELECT * FROM questions WHERE section_id = ? ORDER BY sort_order ASC, q_number ASC",
                (s["id"],),
            )
            q_out = []
            for q in qs:
                q_out.append({
                    "id": q["id"],
                    "q_number": q["q_number"],
                    "prompt": q["prompt"],
                    "extra_data": json.loads(q["extra_data_json"] or "{}"),
                    "correct_answer": q["correct_answer"],
                    "explanation": q["explanation"],
                })
            sec_out.append({
                "id": s["id"],
                "section_code": s["section_code"],
                "title_vi": s["title_vi"],
                "instruction_vi": s["instruction_vi"],
                "game_type": s["game_type"],
                "skill_tag": s["skill_tag"],
                "passage_title": s["passage_title"],
                "passage_text": s["passage_text"],
                "word_bank": json.loads(s["word_bank_json"] or "[]"),
                "questions": q_out,
            })

    return jsonify({
        "lesson": {
            "id": lesson["id"],
            "lesson_code": lesson["lesson_code"],
            "title_en": lesson["title_en"],
            "title_vi": lesson["title_vi"],
            "level_tag": lesson["level_tag"],
            "theme_color": lesson["theme_color"],
            "is_published": bool(lesson["is_published"]),
            "theory": json.loads(lesson["theory_json"] or "{}"),
            "sections": sec_out,
        }
    })


@app.route("/api/teacher/lessons/<int:lesson_id>", methods=["PUT"])
@require_teacher
def teacher_update_lesson(lesson_id: int):
    body = request.get_json(silent=True) or {}
    now = utcnow_iso()
    with get_db() as db:
        existing = db.fetchone("SELECT * FROM lessons WHERE id = ?", (lesson_id,))
        if not existing:
            return jsonify({"error": "Không tìm thấy bài học."}), 404
        db.execute(
            """
            UPDATE lessons
            SET lesson_code = ?, title_en = ?, title_vi = ?, level_tag = ?,
                theme_color = ?, is_published = ?, theory_json = ?, updated_at = ?
            WHERE id = ?
            """,
            (
                body.get("lesson_code", existing["lesson_code"]),
                body.get("title_en", existing["title_en"]),
                body.get("title_vi", existing["title_vi"]),
                body.get("level_tag", existing["level_tag"]),
                body.get("theme_color", existing["theme_color"]),
                1 if body.get("is_published", bool(existing["is_published"])) else 0,
                json.dumps(body["theory"], ensure_ascii=False) if "theory" in body else existing["theory_json"],
                now,
                lesson_id,
            ),
        )
    return jsonify({"ok": True})


@app.route("/api/teacher/lessons/<int:lesson_id>", methods=["DELETE"])
@require_teacher
def teacher_delete_lesson(lesson_id: int):
    with get_db() as db:
        db.execute("DELETE FROM lessons WHERE id = ?", (lesson_id,))
    return jsonify({"ok": True})


@app.route("/api/teacher/sections/<int:section_id>", methods=["PUT"])
@require_teacher
def teacher_update_section(section_id: int):
    body = request.get_json(silent=True) or {}
    with get_db() as db:
        ex = db.fetchone("SELECT * FROM sections WHERE id = ?", (section_id,))
        if not ex:
            return jsonify({"error": "Không tìm thấy phần học."}), 404
        db.execute(
            """
            UPDATE sections
            SET section_code = ?, title_vi = ?, instruction_vi = ?, game_type = ?,
                skill_tag = ?, passage_title = ?, passage_text = ?, word_bank_json = ?
            WHERE id = ?
            """,
            (
                body.get("section_code", ex["section_code"]),
                body.get("title_vi", ex["title_vi"]),
                body.get("instruction_vi", ex["instruction_vi"]),
                body.get("game_type", ex["game_type"]),
                body.get("skill_tag", ex["skill_tag"]),
                body.get("passage_title", ex["passage_title"]),
                body.get("passage_text", ex["passage_text"]),
                json.dumps(body["word_bank"], ensure_ascii=False) if "word_bank" in body else ex["word_bank_json"],
                section_id,
            ),
        )
    return jsonify({"ok": True})


@app.route("/api/teacher/sections/<int:section_id>/questions", methods=["POST"])
@require_teacher
def teacher_add_question(section_id: int):
    body = request.get_json(silent=True) or {}
    with get_db() as db:
        sec = db.fetchone("SELECT * FROM sections WHERE id = ?", (section_id,))
        if not sec:
            return jsonify({"error": "Không tìm thấy phần học."}), 404
        m = db.fetchone("SELECT COALESCE(MAX(q_number), 0) AS mq, COALESCE(MAX(sort_order), 0) AS ms FROM questions WHERE section_id = ?", (section_id,))
        q_num = int(body.get("q_number") or (m["mq"] + 1))
        qid = db.insert_returning_id(
            """
            INSERT INTO questions (section_id, lesson_id, q_number, prompt, extra_data_json, correct_answer, explanation, sort_order)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                section_id,
                sec["lesson_id"],
                q_num,
                (body.get("prompt") or "").strip(),
                json.dumps(body.get("extra_data") or {}, ensure_ascii=False),
                (body.get("correct_answer") or "").strip(),
                (body.get("explanation") or "").strip(),
                m["ms"] + 1,
            ),
        )
    return jsonify({"ok": True, "id": qid})


@app.route("/api/teacher/questions/<int:question_id>", methods=["PUT"])
@require_teacher
def teacher_update_question(question_id: int):
    body = request.get_json(silent=True) or {}
    with get_db() as db:
        ex = db.fetchone("SELECT * FROM questions WHERE id = ?", (question_id,))
        if not ex:
            return jsonify({"error": "Không tìm thấy câu hỏi."}), 404
        db.execute(
            """
            UPDATE questions
            SET q_number = ?, prompt = ?, extra_data_json = ?, correct_answer = ?, explanation = ?
            WHERE id = ?
            """,
            (
                int(body.get("q_number", ex["q_number"])),
                body.get("prompt", ex["prompt"]),
                json.dumps(body["extra_data"], ensure_ascii=False) if "extra_data" in body else ex["extra_data_json"],
                body.get("correct_answer", ex["correct_answer"]),
                body.get("explanation", ex["explanation"]),
                question_id,
            ),
        )
    return jsonify({"ok": True})


@app.route("/api/teacher/questions/<int:question_id>", methods=["DELETE"])
@require_teacher
def teacher_delete_question(question_id: int):
    with get_db() as db:
        db.execute("DELETE FROM questions WHERE id = ?", (question_id,))
    return jsonify({"ok": True})


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5050))
    app.run(host="0.0.0.0", port=port, debug=False)
