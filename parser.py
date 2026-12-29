"""
Intelligent Exam & Answer Key Auto-Parser for LexiQuest.

Supports:
- PDF (.pdf via pypdf), Word (.docx via python-docx), and Plain Text (.txt / pasted text)
- Single-lesson or Multi-lesson PDFs matching the "LESSON XX" classroom format
- General English exams/worksheets (auto-classifies MCQ, Word Form, Verb Form, Cloze, Error Fix, Reorder, Rewrite)
- Optional Teacher Answer Key file ("ĐÁP ÁN GIÁO VIÊN") — automatically pairs answers & Vietnamese explanations
"""

import io
import re
import json
from typing import Dict, List, Any, Optional, Tuple


THEME_PALETTE = [
    "#0f766e",  # Teal
    "#1d4ed8",  # Blue
    "#6d28d9",  # Purple
    "#15803d",  # Emerald
    "#9a3412",  # Amber-Brown
    "#be123c",  # Rose
    "#0369a1",  # Sky
    "#b45309",  # Ochre
]

SECTION_DEFAULTS = {
    "A": ("Dạng từ", "mcq", "Dạng từ", "Khoanh một đáp án đúng nhất."),
    "B": ("Giới từ và cụm cố định", "mcq", "Giới từ & Cụm cố định", "Khoanh một đáp án đúng nhất."),
    "C": ("Từ nối và quan hệ ý nghĩa", "mcq", "Từ nối & Quan hệ ý nghĩa", "Khoanh một đáp án đúng nhất."),
    "D": ("Thì và cấu trúc động từ", "mcq", "Thì & Cấu trúc động từ", "Khoanh một đáp án đúng nhất."),
    "E": ("Cấu tạo từ", "word_form", "Cấu tạo từ", "Biến đổi từ gốc trong ngoặc."),
    "F": ("Chia động từ", "verb_form", "Chia động từ", "Chia động từ cho phù hợp với ngữ cảnh."),
    "G": ("Điền từ theo ngữ cảnh", "cloze", "Điền từ ngữ cảnh", "Chọn từ trong khung để hoàn thành đoạn văn."),
    "H": ("Phát hiện và sửa lỗi", "error_fix", "Phát hiện & Sửa lỗi", "Chọn phần sai trong câu và nhập phần sửa đúng."),
    "I": ("Sắp xếp câu", "reorder", "Sắp xếp câu", "Sắp xếp các cụm từ thành câu hoàn chỉnh."),
    "J": ("Viết lại câu với từ gợi ý", "rewrite", "Viết lại câu", "Viết lại câu sao cho nghĩa không đổi, giữ nguyên từ in hoa."),
}


def extract_text_from_file(file_bytes: bytes, filename: str) -> str:
    lower = (filename or "").lower()
    if lower.endswith(".pdf"):
        try:
            from pypdf import PdfReader
        except ImportError:
            raise RuntimeError("Thiếu thư viện pypdf trên server.")
        reader = PdfReader(io.BytesIO(file_bytes))
        pages = []
        for page in reader.pages:
            txt = page.extract_text() or ""
            pages.append(txt)
        return "\n===PAGE_BREAK===\n".join(pages)
    elif lower.endswith(".docx"):
        try:
            import docx
        except ImportError:
            raise RuntimeError("Thiếu thư viện python-docx trên server.")
        doc = docx.Document(io.BytesIO(file_bytes))
        lines = [p.text for p in doc.paragraphs]
        for table in doc.tables:
            for row in table.rows:
                lines.append("   ".join(cell.text.strip() for cell in row.cells))
        return "\n".join(lines)
    else:
        return file_bytes.decode("utf-8", errors="replace")


def _clean_text(text: str) -> str:
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = text.replace("\u00a0", " ")
    # Remove page footer lines like "LỚP ANH / NGỮ PHÁP & TỪ VỰNG • ... 2 / 8"
    cleaned_lines = []
    for line in text.split("\n"):
        s = line.strip()
        if re.match(r"^LỚP ANH\s*/", s, re.I):
            continue
        if re.match(r"^\d+\s*/\s*\d+$", s):
            continue
        cleaned_lines.append(line)
    return "\n".join(cleaned_lines)


def _infer_game_type_and_skill(sec_code: str, title: str, sample_text: str) -> Tuple[str, str]:
    t = (title or "").lower()
    if "sắp xếp" in t or "reorder" in t or "arrange" in t:
        return "reorder", "Sắp xếp câu"
    if "sửa lỗi" in t or "phát hiện" in t or "error" in t or "mistake" in t:
        return "error_fix", "Phát hiện & Sửa lỗi"
    if "viết lại" in t or "rewrite" in t or "transform" in t:
        return "rewrite", "Viết lại câu"
    if "ngữ cảnh" in t or "đoạn văn" in t or "cloze" in t or "passage" in t:
        return "cloze", "Điền từ ngữ cảnh"
    if "cấu tạo từ" in t or "word form" in t:
        return "word_form", "Cấu tạo từ"
    if "chia động từ" in t or "verb" in t:
        return "verb_form", "Chia động từ"
    if "giới từ" in t or "preposition" in t:
        return "mcq", "Giới từ & Cụm cố định"
    if "từ nối" in t or "liên từ" in t or "conjunction" in t:
        return "mcq", "Từ nối & Quan hệ ý nghĩa"
    if "thì" in t or "cấu trúc" in t or "tense" in t:
        return "mcq", "Thì & Cấu trúc động từ"
    if "dạng từ" in t:
        return "mcq", "Dạng từ"

    # Fallback by content heuristics
    if re.search(r"\bA\.\s+\S+.*\bB\.\s+\S+", sample_text):
        return "mcq", title or "Trắc nghiệm tổng hợp"
    if sample_text.count(" / ") >= 3:
        return "reorder", "Sắp xếp câu"
    if re.search(r"_{3,}.*\([A-Z]{2,}\)", sample_text):
        return "word_form", "Cấu tạo từ"
    if re.search(r"_{3,}.*\([a-z\s]{2,}\)", sample_text):
        return "verb_form", "Chia động từ"
    if re.search(r"\([A-Z]{2,}\)\s*$", sample_text, re.M):
        return "rewrite", "Viết lại câu"

    if sec_code in SECTION_DEFAULTS:
        _, gt, sk, _ = SECTION_DEFAULTS[sec_code]
        return gt, sk
    return "mcq", title or "Luyện tập tổng hợp"


def _parse_theory_page(page_text: str) -> Tuple[str, Dict[str, Any]]:
    """Extract Vietnamese title, grammar cards, key phrases, guided example, and references from page 1."""
    lines = [l.strip() for l in page_text.split("\n") if l.strip()]
    # Filter header line like "LESSON 01 School & free time A2–B1"
    body_lines = []
    for l in lines:
        if re.match(r"^LESSON\s+\d+", l, re.I):
            continue
        if re.match(r"^Họ và tên", l, re.I):
            continue
        body_lines.append(l)

    title_vi = body_lines[0] if body_lines else "Bài học mới"
    rest = body_lines[1:] if len(body_lines) > 1 else []

    theory = {
        "grammar_cards": [],
        "key_phrases": [],
        "guided_example": None,
        "references": "",
    }

    # Find special markers
    phrases_idx = None
    example_idx = None
    ref_idx = None
    for i, l in enumerate(rest):
        if l.startswith("Cụm từ trọng tâm"):
            phrases_idx = i
        elif l.startswith("Ví dụ có hướng dẫn"):
            example_idx = i
        elif l.startswith("Tài liệu tham khảo"):
            ref_idx = i

    grammar_end = min([x for x in [phrases_idx, example_idx, ref_idx, len(rest)] if x is not None])
    grammar_lines = rest[:grammar_end]

    # Heuristic grouping for grammar cards: short Vietnamese heading followed by explanation + English example
    cards = []
    cur_card = None
    for l in grammar_lines:
        is_english_example = bool(re.match(r'^[“"\']?[A-Z][a-z]+(\s+[a-zA-Z0-9,\'\-“”"?\.]+){3,}', l)) and not re.search(
            r"[ăâđêôơưàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]", l, re.I
        )
        is_heading = (len(l) < 62 and not l.endswith(".") and not is_english_example and (cur_card is None or cur_card["example"] or len(cur_card["body"]) > 30))
        if is_heading:
            if cur_card:
                cards.append(cur_card)
            cur_card = {"title": l, "body": "", "example": ""}
        elif cur_card:
            if is_english_example:
                cur_card["example"] = (cur_card["example"] + " " + l).strip()
            else:
                cur_card["body"] = (cur_card["body"] + " " + l).strip()
        else:
            cur_card = {"title": "Ghi chú ngữ pháp", "body": l, "example": ""}
    if cur_card:
        cards.append(cur_card)
    theory["grammar_cards"] = cards

    if phrases_idx is not None:
        end = min([x for x in [example_idx, ref_idx, len(rest)] if x is not None and x > phrases_idx])
        for l in rest[phrases_idx + 1:end]:
            # Lines often have 2 pairs: "eager to háo hức làm gì seek advice xin lời khuyên"
            pairs = re.findall(r"([a-zA-Z][a-zA-Z\s\-']+?)\s+([^\x00-\x7F][^a-zA-Z]+?)(?=\s+[a-zA-Z]{2,}|$)", l)
            if pairs:
                for en, vi in pairs:
                    theory["key_phrases"].append({"en": en.strip(), "vi": vi.strip()})
            else:
                parts = re.split(r"\s{2,}|[-:=–]", l, maxsplit=1)
                if len(parts) == 2:
                    theory["key_phrases"].append({"en": parts[0].strip(), "vi": parts[1].strip()})

    if example_idx is not None:
        end = ref_idx if (ref_idx is not None and ref_idx > example_idx) else len(rest)
        ex_lines = rest[example_idx + 1:end]
        if ex_lines:
            theory["guided_example"] = {
                "prompt": ex_lines[0] if len(ex_lines) >= 1 else "",
                "answer": ex_lines[1] if len(ex_lines) >= 2 else "",
                "note": " ".join(ex_lines[2:]) if len(ex_lines) >= 3 else "",
            }

    if ref_idx is not None:
        theory["references"] = " ".join(rest[ref_idx:]).replace("Tài liệu tham khảo •", "").strip()

    return title_vi, theory


def parse_answer_key(text: str) -> Dict[str, Dict[int, Dict[str, str]]]:
    """
    Parse Teacher Answer Key text.
    Returns mapping: { lesson_code_or_DEFAULT: { q_number: { 'answer': ..., 'explanation': ..., 'error_from': ..., 'error_to': ... } } }
    """
    cleaned = _clean_text(text)
    # Split by LESSON XX if present
    lesson_splits = re.split(r"(?=LESSON\s+\d+)", cleaned, flags=re.I)
    result: Dict[str, Dict[int, Dict[str, str]]] = {}

    for chunk in lesson_splits:
        chunk = chunk.strip()
        if not chunk:
            continue
        m_lesson = re.match(r"LESSON\s+(\d+)", chunk, re.I)
        lesson_key = f"LESSON {int(m_lesson.group(1)):02d}" if m_lesson else "DEFAULT"
        if lesson_key not in result:
            result[lesson_key] = {}

        # Detect current section for special handling of H (error fix) & I/J (full sentence)
        current_sec = ""
        lines = [l.strip() for l in chunk.split("\n") if l.strip() and l.strip() != "===PAGE_BREAK==="]
        i = 0
        while i < len(lines):
            line = lines[i]
            if re.match(r"^LESSON\s+\d+", line, re.I):
                i += 1
                continue
            m_sec = re.match(r"^([A-J])\s+([^\d].*)", line)
            if m_sec and len(line) < 90:
                current_sec = m_sec.group(1).upper()
                i += 1
                continue

            m_q = re.match(r"^(\d{1,3})\.\s*(.+)$", line)
            if m_q:
                q_num = int(m_q.group(1))
                rest = m_q.group(2).strip()
                explanation = ""

                # Check if next line is an explanation (no leading question number or section header)
                next_line = lines[i + 1] if i + 1 < len(lines) else ""
                has_next_expl = (
                    bool(next_line)
                    and not re.match(r"^\d{1,3}\.\s", next_line)
                    and not re.match(r"^[A-J]\s+\S", next_line)
                    and not re.match(r"^LESSON\s+\d+", next_line, re.I)
                )

                # Case 1: MCQ answer like "B. patient be + tính từ mô tả người"
                m_mcq = re.match(r"^([A-D])\.\s*(.+)$", rest)
                if m_mcq and current_sec in ("A", "B", "C", "D", ""):
                    letter = m_mcq.group(1).upper()
                    tail = m_mcq.group(2).strip()
                    # Try splitting answer word vs Vietnamese explanation
                    parts = re.split(r"\s{2,}", tail, maxsplit=1)
                    if len(parts) == 2:
                        ans_text, explanation = parts[0].strip(), parts[1].strip()
                    else:
                        # Heuristic: split where Vietnamese explanation starts
                        m_vi = re.search(
                            r"\s+((?:be|at|on|in|to|of|for|by|with|can|does|did|had|has|have|must|let|too|so|such|if|wish|unless|used|would|while|when|no|not|only|rarely|were|make|ask|tell|warn|agree|avoid|deny|admit|suggest|consider|enjoy|want|hope|prefer|depend|listen|borrow|belong|arrive|pay|apologise|succeed|concentrate|insist|object|account|result|invest|accuse|provide|focus|hinge|consistent|scope|attribute|subject|distinguish|depart|weigh|spite|because|although|despite|however|therefore|whereas|otherwise|instead|since|for|a |an |the |it |this |there |each |two |her |our |sister|parents|reports|air|now|yesterday|last |five |trạng từ|tính từ|danh từ|động từ|chủ ngữ|tân ngữ|ngữ cảnh|nêu |kết quả|đối lập|lựa chọn|thời điểm|điều kiện|hành động|nhượng bộ|chờ |đang |phủ định|mệnh lệnh|thói quen|quá khứ|hiện tại|tương lai|bị động|mục đích|hệ quả|bổ sung|đối chiếu|đưa |giả định|tiếc nuối|ân hận|đảo ngữ|lược |lùi |nguyên mẫu|so sánh|phân từ|câu hỏi|mệnh đề|sự việc|hoàn tất|giải thích|trái với|ngay khi|lý do|tương phản|dừng lại|thấy |xuyên qua|mệt |gần như|phản đối|nâng cao|độ chính xác|độ tin cậy|gây hiểu lầm|khiếu nại|đôi bên|khả năng|tính khả thi|lời khai|uy tín|củng cố|dư địa|xét đến|diễn đạt|suy ra|đặt |ở chỗ|kết luận|độc lập).*)$",
                            tail,
                            re.I,
                        )
                        if m_vi and m_vi.start() > 0:
                            ans_text = tail[:m_vi.start()].strip()
                            explanation = m_vi.group(1).strip()
                        else:
                            ans_text = tail
                    result[lesson_key][q_num] = {
                        "answer": letter,
                        "answer_text": ans_text,
                        "explanation": explanation,
                    }
                    i += 1
                    continue

                # Case 2: Section H (Error fix): "walk  walks" + next line explanation
                if current_sec == "H":
                    parts = re.split(r"\s{2,}|->|→", rest, maxsplit=1)
                    err_from, err_to = (parts[0].strip(), parts[1].strip()) if len(parts) == 2 else (rest, "")
                    if not err_to:
                        toks = rest.split()
                        if len(toks) == 2:
                            err_from, err_to = toks[0], toks[1]
                    if has_next_expl:
                        explanation = next_line
                        i += 2
                    else:
                        i += 1
                    result[lesson_key][q_num] = {
                        "answer": f"{err_from} -> {err_to}".strip(" ->"),
                        "error_text": err_from,
                        "correction": err_to,
                        "explanation": explanation,
                    }
                    continue

                # Case 3: Section I or J (Full sentence) + optional next line explanation
                if current_sec in ("I", "J") or re.search(r"[.?!]$", rest):
                    if has_next_expl:
                        explanation = next_line
                        i += 2
                    else:
                        i += 1
                    result[lesson_key][q_num] = {
                        "answer": rest,
                        "explanation": explanation,
                    }
                    continue

                # Case 4: E / F / G (word/verb/cloze) — word + explanation on same line
                parts = re.split(r"\s{2,}", rest, maxsplit=1)
                if len(parts) == 2:
                    ans, explanation = parts[0].strip(), parts[1].strip()
                else:
                    # Handle "had … started sự việc..." or single/two word English answer + explanation
                    m_two = re.match(r"^([a-zA-Z']+(?:\s+(?:\.\.\.|…|[a-zA-Z']+)){0,3})\s+(.+)$", rest)
                    if m_two:
                        # Prefer keeping only English verb/word tokens at start
                        tokens = rest.split()
                        ans_toks = []
                        expl_toks = []
                        hit_expl = False
                        for idx_t, tok in enumerate(tokens):
                            if not hit_expl and idx_t == 0:
                                ans_toks.append(tok)
                            elif not hit_expl and tok in ("...", "…"):
                                ans_toks.append("...")
                            elif not hit_expl and re.match(r"^[a-zA-Z']+$", tok) and len(ans_toks) <= 3 and tok.lower() in (
                                "to", "be", "been", "have", "has", "had", "not", "will", "would", "is", "are", "was", "were",
                                "having", "did", "does", "do", "sleeping", "help", "come", "eating", "started", "driving",
                                "let", "walk", "known", "built", "published", "cleaned", "receive", "finished", "shared",
                                "measured", "noticed", "rewrite", "completed", "kept", "broken", "had", "conducted",
                                "realise", "explained", "informed",
                            ):
                                ans_toks.append(tok)
                            else:
                                hit_expl = True
                                expl_toks.append(tok)
                        ans = " ".join(ans_toks).replace("…", "...")
                        explanation = " ".join(expl_toks)
                    else:
                        ans = rest
                result[lesson_key][q_num] = {
                    "answer": ans,
                    "explanation": explanation,
                }
                i += 1
                continue
            i += 1

    return result


def _parse_mcq_section(sec_text: str) -> List[Dict[str, Any]]:
    questions = []
    # Match numbered questions: "01. prompt...\nA. ... B. ... C. ... D. ..."
    pattern = re.compile(
        r"(?:^|\n)\s*(\d{1,3})\.\s*(.+?)\n\s*A\.\s*(.+?)\s+B\.\s*(.+?)\s+C\.\s*(.+?)\s+D\.\s*(.+?)(?=\n\s*\d{1,3}\.\s|\Z)",
        re.S,
    )
    for m in pattern.finditer(sec_text):
        q_num = int(m.group(1))
        prompt = re.sub(r"\s+", " ", m.group(2)).strip()
        opts = {
            "A": re.sub(r"\s+", " ", m.group(3)).strip(),
            "B": re.sub(r"\s+", " ", m.group(4)).strip(),
            "C": re.sub(r"\s+", " ", m.group(5)).strip(),
            "D": re.sub(r"\s+", " ", m.group(6)).strip(),
        }
        questions.append({
            "q_number": q_num,
            "prompt": prompt,
            "extra_data": {"options": opts},
            "correct_answer": "A",
            "explanation": "",
        })

    # Fallback for vertical options (A. on one line, B. on next line)
    if not questions:
        blocks = re.split(r"(?=(?:^|\n)\s*\d{1,3}\.\s+)", sec_text)
        for blk in blocks:
            blk = blk.strip()
            m_h = re.match(r"^(\d{1,3})\.\s*(.+)", blk, re.S)
            if not m_h:
                continue
            q_num = int(m_h.group(1))
            body = m_h.group(2)
            m_a = re.search(r"(?:^|\s)A[\.\)]\s*", body)
            if not m_a:
                continue
            prompt = re.sub(r"\s+", " ", body[:m_a.start()]).strip()
            opt_part = body[m_a.start():]
            opts = {}
            for k, nxt in [("A", "B"), ("B", "C"), ("C", "D"), ("D", None)]:
                if nxt:
                    mo = re.search(rf"(?:^|\s){k}[\.\)]\s*(.+?)(?=(?:\s+{nxt}[\.\)]\s)|\Z)", opt_part, re.S)
                else:
                    mo = re.search(rf"(?:^|\s){k}[\.\)]\s*(.+)$", opt_part, re.S)
                if mo:
                    opts[k] = re.sub(r"\s+", " ", mo.group(1)).strip()
            if len(opts) >= 2:
                questions.append({
                    "q_number": q_num,
                    "prompt": prompt,
                    "extra_data": {"options": opts},
                    "correct_answer": "A",
                    "explanation": "",
                })
    return questions


def _parse_cloze_section(sec_text: str) -> Tuple[str, str, List[str], List[Dict[str, Any]]]:
    # Strip "Phiếu trả lời" section at bottom
    sec_text = re.split(r"Phiếu trả lời", sec_text, maxsplit=1)[0].strip()
    lines = [l.strip() for l in sec_text.split("\n") if l.strip() and l.strip() != "===PAGE_BREAK==="]

    passage_title = ""
    word_bank: List[str] = []
    passage_lines: List[str] = []

    idx = 0
    # First non-instruction short line is passage title
    while idx < len(lines):
        l = lines[idx]
        if l.startswith("Chọn từ trong khung") or l.startswith("Mỗi từ dùng"):
            idx += 1
            continue
        if not passage_title and not re.search(r"\(\d+\)", l) and len(l) < 80:
            passage_title = l
            idx += 1
            continue
        break

    # Next few lines without punctuation/numbers are the word bank
    while idx < len(lines):
        l = lines[idx]
        if l.startswith("Chọn từ trong khung"):
            idx += 1
            continue
        if re.search(r"\(\d+\)", l) or len(l) > 75 or "." in l:
            break
        # Split whitespace-separated words
        toks = [w.strip() for w in l.split() if w.strip()]
        if toks and all(re.match(r"^[a-zA-Z\-']+$", w) for w in toks):
            word_bank.extend(toks)
            idx += 1
        else:
            break

    passage_lines = lines[idx:]
    passage_text = "\n".join(passage_lines)
    # Normalize blank markers: "(61) ________"
    blank_nums = [int(n) for n in re.findall(r"\((\d{1,3})\)\s*_{2,}", passage_text)]
    if not blank_nums:
        blank_nums = [int(n) for n in re.findall(r"\((\d{1,3})\)", passage_text)]

    questions = []
    for bn in blank_nums:
        # Grab surrounding snippet for prompt preview
        m_snip = re.search(rf"([^.!?\n]*\({bn}\)[^.!?\n]*[.!?]?)", passage_text)
        snip = re.sub(r"\s+", " ", m_snip.group(1)).strip() if m_snip else f"Chỗ trống ({bn})"
        questions.append({
            "q_number": bn,
            "prompt": snip,
            "extra_data": {"blank_number": bn},
            "correct_answer": "",
            "explanation": "",
        })
    return passage_title, passage_text, word_bank, questions


def _parse_numbered_lines(sec_text: str, game_type: str) -> List[Dict[str, Any]]:
    questions = []
    # Join wrapped lines that belong to the same numbered item
    lines = [l.strip() for l in sec_text.split("\n") if l.strip() and l.strip() != "===PAGE_BREAK==="]
    items: List[Tuple[int, str]] = []
    for l in lines:
        m = re.match(r"^(\d{1,3})\.\s*(.+)$", l)
        if m:
            items.append((int(m.group(1)), m.group(2).strip()))
        elif items and not re.match(r"^(Mỗi câu|Dùng đủ|Viết lại|Biến đổi|Chia động từ)", l):
            q_n, prev = items[-1]
            items[-1] = (q_n, prev + " " + l)

    for q_num, text in items:
        extra: Dict[str, Any] = {}
        prompt = text

        if game_type == "word_form":
            m_root = re.search(r"\(([A-Z\-]+)\)\s*$", text)
            if m_root:
                extra["root_word"] = m_root.group(1)
                prompt = text[:m_root.start()].strip()
            # Check Vietnamese hint in parentheses before root word
            m_hint = re.search(r"\(([^A-Z()]+)\)\s*$", prompt)
            if m_hint:
                extra["hint"] = m_hint.group(1).strip()
                prompt = prompt[:m_hint.start()].strip()

        elif game_type == "verb_form":
            # Extract all parenthetical cues at the end: "(would) (notice)" or "(make)" or "(giả định thức) (keep)"
            cues = re.findall(r"\(([^()]+)\)", text)
            if cues:
                extra["cue"] = " / ".join(cues)
                # Strip trailing parentheticals from prompt
                prompt = re.sub(r"(\s*\([^()]+\))+\s*$", "", text).strip()
            blanks = len(re.findall(r"_{3,}", prompt))
            extra["blanks"] = max(1, blanks)

        elif game_type == "reorder":
            chunks = [c.strip() for c in text.split("/") if c.strip()]
            extra["chunks"] = chunks
            prompt = " / ".join(chunks)

        elif game_type == "rewrite":
            m_kw = re.search(r"\(([A-Z\s\-']+)\)\s*$", text)
            if m_kw:
                extra["keyword"] = m_kw.group(1).strip()
                prompt = text[:m_kw.start()].strip()

        elif game_type == "error_fix":
            extra["error_text"] = ""
            extra["correction"] = ""

        questions.append({
            "q_number": q_num,
            "prompt": prompt,
            "extra_data": extra,
            "correct_answer": "",
            "explanation": "",
        })
    return questions


def parse_exam_and_answers(
    exam_text: str,
    answer_text: str = "",
    default_title: str = "Bài học mới",
    default_level: str = "A2–B1",
) -> List[Dict[str, Any]]:
    """
    Main entry point: parse exam text + optional answer key text into structured Lessons
    ready for preview & permanent persistence.
    """
    cleaned_exam = _clean_text(exam_text)
    answer_map = parse_answer_key(answer_text) if answer_text.strip() else {}

    # Check if exam has explicit "LESSON XX" headers
    lesson_blocks = re.split(r"(?=LESSON\s+\d+)", cleaned_exam, flags=re.I)
    lesson_blocks = [b.strip() for b in lesson_blocks if b.strip()]

    # Group pages belonging to the same LESSON XX (since every page in the PDF repeats "LESSON 01 ...")
    grouped_lessons: List[Tuple[str, str, str, List[str]]] = []
    seen_codes: Dict[str, int] = {}

    for blk in lesson_blocks:
        m_hdr = re.match(r"^LESSON\s+(\d+)\s+([^\n]+)", blk, re.I)
        if m_hdr:
            code = f"LESSON {int(m_hdr.group(1)):02d}"
            hdr_rest = m_hdr.group(2).strip()
            # Split title_en and level_tag (e.g. "School & free time A2–B1" or "Evidence & decisions Nâng cao · B2–C1")
            m_lvl = re.search(r"((?:Nâng cao\s*[·•\-]\s*)?[A-C][12]\s*[–\-]\s*[A-C][12])\s*$", hdr_rest)
            if m_lvl:
                title_en = hdr_rest[:m_lvl.start()].strip()
                level_tag = m_lvl.group(1).strip()
            else:
                title_en = hdr_rest
                level_tag = default_level

            body_after_hdr = blk[m_hdr.end():].strip()
            if code in seen_codes:
                grouped_lessons[seen_codes[code]][3].append(body_after_hdr)
            else:
                seen_codes[code] = len(grouped_lessons)
                grouped_lessons.append((code, title_en, level_tag, [body_after_hdr]))
        else:
            # Generic exam without LESSON XX header
            if "CUSTOM" in seen_codes:
                grouped_lessons[seen_codes["CUSTOM"]][3].append(blk)
            else:
                seen_codes["CUSTOM"] = len(grouped_lessons)
                grouped_lessons.append(("NEW LESSON", default_title, default_level, [blk]))

    parsed_lessons: List[Dict[str, Any]] = []

    for idx_l, (code, title_en, level_tag, pages) in enumerate(grouped_lessons):
        full_body = "\n".join(pages)
        # First page might be theory page if it doesn't start with section A / numbered questions
        theory = {
            "grammar_cards": [],
            "key_phrases": [],
            "guided_example": None,
            "references": "",
        }
        title_vi = title_en

        if pages and not re.search(r"(?:^|\n)\s*A\s+Dạng từ", pages[0]) and not re.search(r"(?:^|\n)\s*0?1\.\s", pages[0]):
            title_vi, theory = _parse_theory_page(pages[0])
            exercise_body = "\n".join(pages[1:])
        else:
            exercise_body = full_body

        # Split exercise_body into sections A..J (or Part 1..N)
        sec_pattern = re.compile(
            r"(?:^|\n)\s*([A-J])\s+(Dạng từ|Giới từ[^\n]*|Từ nối[^\n]*|Thì và[^\n]*|Cấu tạo từ|Chia động từ|Điền từ[^\n]*|Phát hiện[^\n]*|Sắp xếp câu|Viết lại câu[^\n]*)",
            re.M,
        )
        matches = list(sec_pattern.finditer(exercise_body))

        sections: List[Dict[str, Any]] = []
        if matches:
            for mi, m in enumerate(matches):
                sec_code = m.group(1).upper()
                raw_title = m.group(2).strip()
                # Strip trailing instruction like "Khoanh một đáp án đúng nhất." or "Câu 61–70"
                raw_title = re.sub(
                    r"\s*(Khoanh một đáp án đúng nhất\.|Biến đổi từ gốc\.|Chia động từ cho phù hợp với ngữ cảnh\.|Câu\s+\d+[–\-]\d+).*$",
                    "",
                    raw_title,
                ).strip()
                start_pos = m.end()
                end_pos = matches[mi + 1].start() if mi + 1 < len(matches) else len(exercise_body)
                sec_body = exercise_body[start_pos:end_pos].strip()

                game_type, skill_tag = _infer_game_type_and_skill(sec_code, raw_title, sec_body)
                default_inst = SECTION_DEFAULTS.get(sec_code, ("", "", "", ""))[3]

                passage_title, passage_text, word_bank = "", "", []
                if game_type == "mcq":
                    qs = _parse_mcq_section(sec_body)
                elif game_type == "cloze":
                    passage_title, passage_text, word_bank, qs = _parse_cloze_section(sec_body)
                else:
                    qs = _parse_numbered_lines(sec_body, game_type)

                sections.append({
                    "section_code": sec_code,
                    "title_vi": raw_title or SECTION_DEFAULTS.get(sec_code, (f"Phần {sec_code}",))[0],
                    "instruction_vi": default_inst,
                    "game_type": game_type,
                    "skill_tag": skill_tag,
                    "passage_title": passage_title,
                    "passage_text": passage_text,
                    "word_bank": word_bank,
                    "questions": qs,
                })
        else:
            # Generic auto-splitter! Split any arbitrary uploaded exam into game quests of 10 questions
            mcqs = _parse_mcq_section(exercise_body)
            if mcqs:
                chunk_size = 10
                for ci in range(0, len(mcqs), chunk_size):
                    sub = mcqs[ci:ci + chunk_size]
                    letter_code = chr(ord("A") + (ci // chunk_size))
                    sections.append({
                        "section_code": letter_code,
                        "title_vi": f"Chặng {ci // chunk_size + 1} (Câu {sub[0]['q_number']}–{sub[-1]['q_number']})",
                        "instruction_vi": "Chọn một đáp án đúng nhất.",
                        "game_type": "mcq",
                        "skill_tag": "Trắc nghiệm tổng hợp",
                        "passage_title": "",
                        "passage_text": "",
                        "word_bank": [],
                        "questions": sub,
                    })
            else:
                # Try generic numbered questions
                gt, sk = _infer_game_type_and_skill("A", default_title, exercise_body)
                qs = _parse_numbered_lines(exercise_body, gt)
                if qs:
                    chunk_size = 10
                    for ci in range(0, len(qs), chunk_size):
                        sub = qs[ci:ci + chunk_size]
                        letter_code = chr(ord("A") + (ci // chunk_size))
                        sections.append({
                            "section_code": letter_code,
                            "title_vi": f"Chặng {ci // chunk_size + 1} (Câu {sub[0]['q_number']}–{sub[-1]['q_number']})",
                            "instruction_vi": "Hoàn thành các câu sau.",
                            "game_type": gt,
                            "skill_tag": sk,
                            "passage_title": "",
                            "passage_text": "",
                            "word_bank": [],
                            "questions": sub,
                        })

        # Pair with answer key if available
        ans_for_lesson = answer_map.get(code) or answer_map.get("DEFAULT") or {}
        if not ans_for_lesson and len(answer_map) == 1:
            ans_for_lesson = next(iter(answer_map.values()))

        for sec in sections:
            for q in sec["questions"]:
                ak = ans_for_lesson.get(q["q_number"])
                if ak:
                    q["correct_answer"] = ak.get("answer", q["correct_answer"])
                    q["explanation"] = ak.get("explanation", q["explanation"])
                    if sec["game_type"] == "error_fix" and ak.get("error_text"):
                        q["extra_data"]["error_text"] = ak["error_text"]
                        q["extra_data"]["correction"] = ak.get("correction", "")

        parsed_lessons.append({
            "lesson_code": code,
            "title_en": title_en or default_title,
            "title_vi": title_vi or title_en or default_title,
            "level_tag": level_tag,
            "theme_color": THEME_PALETTE[idx_l % len(THEME_PALETTE)],
            "theory": theory,
            "sections": sections,
        })

    return parsed_lessons
