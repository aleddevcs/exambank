"""Build the question bank data for each unit from the WJEC PDFs.

For every question it crops the exact question (without the blank answer lines)
and the exact mark scheme rows from the PDFs, saves them as WebP images, and
writes data/<unit>.json with the extracted text, marks and image paths.

Run from the repo root:  python3 scripts/build.py [unit1 unit3 unit4]
Needs: pip install pymupdf pillow
"""
import io, json, re, sys, unicodedata
from pathlib import Path
import pymupdf as fitz
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
ZOOM = 2.2          # render scale (1pt -> 2.2px)
GAP_PX = 14         # gap between stitched pieces
WEBP_Q = 82

def render(page, rect):
    pix = page.get_pixmap(matrix=fitz.Matrix(ZOOM, ZOOM), clip=rect, alpha=False)
    return Image.open(io.BytesIO(pix.tobytes("png"))).convert("RGB")

def stitch(images):
    if not images:
        return None
    w = max(i.width for i in images)
    h = sum(i.height for i in images) + GAP_PX * (len(images) - 1)
    out = Image.new("RGB", (w, h), "white")
    y = 0
    for im in images:
        out.paste(im, (0, y)); y += im.height + GAP_PX
    return out

def save(img, path):
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path, "WEBP", quality=WEBP_Q, method=6)
    return str(path.relative_to(ROOT)).replace("\\", "/")

def lines_of(page):
    out = []
    for b in page.get_text("dict")["blocks"]:
        if b["type"] != 0:
            continue
        for l in b["lines"]:
            t = "".join(s["text"] for s in l["spans"])
            if t.strip():
                out.append((fitz.Rect(l["bbox"]), t))
    return out

# ---------------------------------------------------------------- year ranges
def year_starts(doc, pattern):
    starts = []
    for i, p in enumerate(doc):
        t = p.get_text()
        m = re.search(pattern, t)
        if m:
            starts.append((int(m.group(1)), i))
    return starts

def ranges(starts, n):
    return {y: (s, (starts[k + 1][1] if k + 1 < len(starts) else n))
            for k, (y, s) in enumerate(starts)}

# ---------------------------------------------------------------- text for the AI marking prompt
PUA = {0xF0B7: "•", 0xF0A7: "▪", 0xF0D8: "➢", 0xF0FC: "✓", 0xF0E0: "→", 0xF03D: "=", 0xF070: "π",
       0xF02D: "-", 0xF0AE: "→", 0xF0D7: "×", 0xF0B4: "×", 0xF0B1: "±", 0xF0A3: "≤", 0xF0B3: "≥"}
BOOL_OK = re.compile(r"[A-Z().+⊕·\s]*[A-Z][A-Z().+⊕·\s]*")

def _plain(ch):
    o = ord(ch)
    if 0x1D400 <= o <= 0x1D7FF:                      # maths italic/bold letters, e.g. 𝐴
        return unicodedata.normalize("NFKC", ch)
    return PUA.get(o, ch)

def not_bars(page, rect, chars):
    """Groups of characters with a drawn bar over them (Boolean NOT), as lists of char indexes."""
    groups = []
    for d in page.get_drawings():
        r = d["rect"]
        # a bar drawn as a hairline has zero height, and an empty rect never "intersects"
        if not (r.height < 1.6 and 3 < r.width < 160 and rect.intersects(r + (0, -1, 0, 1))):
            continue
        idx = [i for i, (cr, ch) in enumerate(chars)
               if ch.strip() and cr.x1 > r.x0 + 0.5 and cr.x0 < r.x1 - 0.5
               and cr.x0 >= r.x0 - 4 and cr.x1 <= r.x1 + 4
               and cr.y0 - 4 <= r.y0 <= cr.y0 + 0.45 * cr.height]
        if not idx:
            continue
        x0 = min(chars[i][0].x0 for i in idx); x1 = max(chars[i][0].x1 for i in idx)
        covered = "".join(_plain(chars[i][1]) for i in sorted(idx, key=lambda i: chars[i][0].x0))
        if r.x0 >= x0 - 3 and r.x1 <= x1 + 3 and BOOL_OK.fullmatch(covered):
            groups.append(idx)
    return groups

def _combining_not(m):
    letters = m.group(1).replace("\u0305", "")
    return "NOT " + letters if len(letters) == 1 else f"NOT({letters})"

def _lines(page, rect):
    """Each text line in rect as a list of [bbox, char], top to bottom then left to right."""
    out = []
    for b in page.get_text("rawdict", clip=rect)["blocks"]:
        for l in b.get("lines", []):
            line = [[fitz.Rect(c["bbox"]), c["c"]] for sp in l["spans"] for c in sp["chars"]]
            if any(c.strip() for _, c in line):
                out.append((l["dir"], line))
    out = [line for d, line in out if d == (1.0, 0.0)]
    return sorted(out, key=lambda l: (round(max(r.y1 for r, _ in l) / 2), l[0][0].x0))

def prompt_text(page, rect):
    """The text in rect as get_text("text", sort=True) lays it out, but with NOT bars written as
    NOT(...) and odd font characters made plain."""
    t = page.get_text("text", clip=rect, sort=True)
    edits, pos = [], 0
    for line in _lines(page, rect):
        key = [c for _, c in line if c.strip()]
        body = r"\s*".join(map(re.escape, key))
        whole = re.compile(r"(?<!\S)" + body + r"(?!\S)")
        m = whole.search(t, pos) or re.compile(body).search(t, pos)
        groups = not_bars(page, rect, line)
        if not m and groups:
            m = whole.search(t) or re.compile(body).search(t)
        if not m:
            if groups:
                print("  could not place NOT bars in:", "".join(key))
            continue
        pos = max(pos, m.end())
        if not groups:
            continue
        before, after = {}, {}
        for g in groups:
            g = sorted(g, key=lambda i: line[i][0].x0)
            before[g[0]] = before.get(g[0], "") + ("NOT " if len(g) == 1 else "NOT(")
            after[g[-1]] = ("" if len(g) == 1 else ")") + after.get(g[-1], "")
        marked = "".join(before.get(i, "") + c + after.get(i, "") for i, (_, c) in enumerate(line)).strip()
        edits.append((m.start(), m.end(), marked))
    for start, end, marked in sorted(set(edits), reverse=True):
        t = t[:start] + marked + t[end:]
    t = "".join(_plain(c) for c in t)
    t = re.sub("[ĀĒĪŌŪȲ]", lambda m: "NOT " + unicodedata.normalize("NFD", m.group())[0], t)
    t = re.sub(r"¯\s?([A-Z])", r"NOT \1", t)          # bar stored as a separate macron before the letter
    # letters carrying a combining overline: a run of them is one NOT group
    t = re.sub(r"([A-Z])\u0D25", r"NOT \1", t)       # some mark schemes draw the bar with a Malayalam glyph
    t = re.sub(r"((?:[^\s\u0305]\u0305+)+)", _combining_not, t)
    return t

# ---------------------------------------------------------------- question paper
QP_TOP, QP_BOTTOM, QP_LEFT, QP_RIGHT = 74, 795, 50, 540
Q_START = re.compile(r"^\s*(\d{1,2})\.(\s|$)")

def cover_marks(page):
    t = page.get_text()
    t = t[t.find("Awarded"):] if "Awarded" in t else t
    pairs = re.findall(r"(?m)^\s*(\d{1,2})\.\s*\n\s*(\d{1,2})\s*$", t)
    return {int(q): int(m) for q, m in pairs}

def qp_elements(page, y0, y1):
    """Vertical extents of real content between y0 and y1 (answer lines removed)."""
    els = []
    for r, t in lines_of(page):
        if r.x0 >= QP_RIGHT or r.y1 <= y0 or r.y0 >= y1 or r.y0 < QP_TOP or r.y0 >= QP_BOTTOM:
            continue
        if re.search(r"Examiner|^\s*only\s*$|Turn over|WJEC CBAC|2500U10|BLANK PAGE|PLEASE DO NOT WRITE", t):
            continue
        els.append((r.y0, r.y1))
    drawings = page.get_drawings()
    dashed_y = [d["rect"].y0 for d in drawings if d.get("dashes") and d["dashes"] not in ("[] 0",)]
    for d in drawings:
        r = d["rect"]
        if r.x0 >= QP_RIGHT - 3 or r.y1 <= y0 or r.y0 >= y1 or r.y0 < QP_TOP or r.y1 > QP_BOTTOM + 5:
            continue
        horiz = r.height < 1.5
        if d.get("dashes") and d["dashes"] not in ("[] 0",) and horiz:
            continue                                  # dotted answer line
        if horiz and r.width > 100 and any(abs(r.y0 - y) < 1.5 for y in dashed_y):
            continue                                  # solid twin of an answer line
        if r.width < 0.5 and r.height < 0.5:
            continue
        if r.width > 400 and r.height > 300:
            continue                                  # page frame / answer box (2024+ papers)
        if r.y0 >= 765 and r.width < 6:
            continue                                  # barcode bars at the foot of the page
        els.append((max(r.y0, y0), min(r.y1, y1)))
    for info in page.get_image_info():
        r = fitz.Rect(info["bbox"])
        if r.x0 < QP_RIGHT and r.y1 > y0 and r.y0 < y1:
            els.append((max(r.y0, y0), min(r.y1, y1)))
    return els

def mark_spans(page):
    out = []
    for b in page.get_text("dict")["blocks"]:
        if b["type"] != 0:
            continue
        for l in b["lines"]:
            for sp in l["spans"]:
                mm = re.search(r"\[\s*(\d{1,2})\s*\]\s*$", sp["text"])
                r = fitz.Rect(sp["bbox"])
                if mm and r.x1 > 490 and r.x0 < QP_RIGHT:
                    out.append((r, int(mm.group(1))))
    return out

def clusters(els, gap=30):
    els = sorted(els)
    out = []
    for a, b in els:
        if out and a - out[-1][1] <= gap:
            out[-1][1] = max(out[-1][1], b)
        else:
            out.append([a, b])
    return out

def parse_qp(doc, year, start, end):
    cover = cover_marks(doc[start])
    # find question starts and end of paper
    starts, stop = [], None
    expect = 1
    for pn in range(start + 1, end):
        page = doc[pn]
        txt = page.get_text()
        for r, t in sorted(lines_of(page), key=lambda x: x[0].y0):
            if "END OF PAPER" in t and stop is None:
                stop = (pn, r.y0)
            m = Q_START.match(t)
            if m and r.x0 < 66 and QP_TOP <= r.y0 < QP_BOTTOM and int(m.group(1)) == expect and stop is None:
                starts.append((expect, pn, r.y0)); expect += 1
        if stop:
            break
    if stop is None:
        stop = (end - 1, QP_BOTTOM)
    questions = []
    for k, (q, pn, y) in enumerate(starts):
        nxt = starts[k + 1] if k + 1 < len(starts) else (None, stop[0], stop[1])
        pieces, texts = [], []
        for p in range(pn, nxt[1] + 1):
            page = doc[p]
            if "BLANK PAGE" in page.get_text() or "For continuation only" in page.get_text():
                continue
            y0 = y - 2 if p == pn else QP_TOP
            y1 = nxt[2] - 2 if p == nxt[1] else QP_BOTTOM
            if y1 <= y0:
                continue
            for a, b in clusters(qp_elements(page, y0, y1)):
                rect = fitz.Rect(QP_LEFT, a - 4, QP_RIGHT, b + 4)
                pieces.append((page, rect))
                texts.append(prompt_text(page, rect))
        text = clean("\n".join(texts))
        marks = 0
        for page, rect in pieces:   # mark allocations, e.g. [6], sit at the right-hand end of a line
            for r, t in mark_spans(page):
                if rect.y0 <= r.y0 < rect.y1:
                    marks += t
        questions.append(dict(q=q, pieces=pieces, text=text, marks=marks,
                              coverMarks=cover.get(q), pages=[pn + 1 - start]))
    return questions, cover

def clean(t):
    t = t.replace("\t", " ").replace(" ", " ")
    t = re.sub(r"[ ]{2,}", " ", t)
    t = re.sub(r" *\n *", "\n", t)
    t = re.sub(r"\n{3,}", "\n\n", t)
    return t.strip()

# ---------------------------------------------------------------- mark scheme
MS_TOP, MS_BOTTOM = 55, 790
MS_LABEL = re.compile(r"^\s*(\d{1,2})(?=[a-z.(\s]|$)")
MS_HEADER = re.compile(r"^\s*(Q|Question|Number)\s*$")

def ms_labels(page):
    out = []
    for r, t in lines_of(page):
        if r.x0 < 100 and MS_TOP < r.y0 < MS_BOTTOM:
            m = MS_LABEL.match(t)
            if m:
                out.append((int(m.group(1)), r.y0, r.x0))
    return sorted(out, key=lambda x: x[1])

def content_box(page, y0, y1):
    xs0, xs1, ys0, ys1 = [], [], [], []
    for r, t in lines_of(page):
        if re.fullmatch(r"\s*\d{1,3}\s*", t) and 230 < r.x0 and r.x1 < 370:
            continue                                  # page number
        if r.y1 > y0 and r.y0 < y1 and "WJEC CBAC" not in t:
            xs0.append(r.x0); xs1.append(r.x1); ys0.append(r.y0); ys1.append(r.y1)
    for d in page.get_drawings():
        r = d["rect"]
        if r.y1 > y0 and r.y0 < y1:
            xs0.append(r.x0); xs1.append(r.x1); ys0.append(max(r.y0, y0)); ys1.append(min(r.y1, y1))
    for info in page.get_image_info():
        r = fitz.Rect(info["bbox"])
        if r.y1 > y0 and r.y0 < y1:
            xs0.append(r.x0); xs1.append(r.x1); ys0.append(max(r.y0, y0)); ys1.append(min(r.y1, y1))
    if not ys0:
        return None
    return fitz.Rect(min(xs0) - 3, max(min(ys0), y0) - 1, max(xs1) + 3, min(max(ys1) + 2, y1))

def first_column_right(page, y):
    """Right edge of the table's first (question number) column near height y."""
    xs = sorted({round(d["rect"].x0) for d in page.get_drawings()
                 if d["rect"].width < 2 and d["rect"].height > 8
                 and d["rect"].y0 - 30 <= y <= d["rect"].y1 + 30})
    cols = []
    for x in xs:
        if not cols or x - cols[-1] > 6:
            cols.append(x)
    return cols[1] if len(cols) >= 2 else 100

def row_top(page, y):
    """y of the table rule just above a label (so crops start exactly on a row border)."""
    best = None
    for d in page.get_drawings():
        r = d["rect"]
        if r.height < 1.5 and r.width > 150 and y - 25 <= r.y0 <= y + 1:
            best = r.y0 if best is None else max(best, r.y0)
    return (best - 1) if best is not None else y - 6

def row_bottom(page, y):
    best = None
    for d in page.get_drawings():
        r = d["rect"]
        if r.height < 1.5 and r.width > 150 and y <= r.y0 <= y + 25:
            best = r.y0 if best is None else min(best, r.y0)
    return (best + 1) if best is not None else y + 4

def header_row(page):
    """(top, bottom) of the table's column-header row (Q / Answer / Marks / AO1 ...), if any."""
    heads = [r for r, t in lines_of(page)
             if (MS_HEADER.match(t) and r.x0 < 130) or re.fullmatch(r"\s*AO1\s*", t)]
    if not heads:
        return None
    r = min(heads, key=lambda r: r.y0)
    return row_top(page, r.y0), row_bottom(page, r.y1 - 2)

def parse_ms(doc, start, end, nq):
    found, cur = [], 0
    header = None
    for pn in range(start, end):
        page = doc[pn]
        for q, y, x in ms_labels(page):
            if x > first_column_right(page, y):
                continue                          # not in the question column, e.g. code line numbers
            if q == cur + 1 and q <= nq:
                found.append((q, pn, row_top(page, y))); cur = q
        if header is None and found:
            hr = header_row(page)
            if hr and hr[1] <= found[0][2] + 2:
                header = (pn, *hr)
    result = {}
    for k, (q, pn, y) in enumerate(found):
        nxt = found[k + 1] if k + 1 < len(found) else (None, end - 1, MS_BOTTOM + 1)
        pieces, texts = [], []
        for p in range(pn, nxt[1] + 1):
            page = doc[p]
            y0 = y if p == pn else MS_TOP
            if p != pn:
                hr = header_row(page)
                if hr and hr[0] < MS_TOP + 120:
                    y0 = max(y0, hr[1])               # skip the repeated table header
            y1 = nxt[2] + 1.2 if p == nxt[1] and nxt[0] else MS_BOTTOM
            if y1 - y0 < 5:
                continue
            box = content_box(page, y0, y1)
            if box is None or box.height < 6:
                continue
            pieces.append((page, box))
            texts.append(prompt_text(page, box))
        result[q] = dict(pieces=pieces, text=clean("\n".join(texts)))
    return result, header

# ---------------------------------------------------------------- main
UNITS = {
    # unit: (code on the papers, how the PDFs are stored)
    "unit1": dict(combined=("source/unit1/Unit 1 - All.pdf", "source/unit1/Unit 1 - All - MS.pdf")),
    "unit3": dict(per_year="source/unit3"),
    "unit4": dict(per_year="source/unit4"),
}

def papers(cfg):
    """Yield (year, qp_doc, qp_start, qp_end, ms_doc, ms_start, ms_end)."""
    if "combined" in cfg:
        qp = fitz.open(ROOT / cfg["combined"][0]); ms = fitz.open(ROOT / cfg["combined"][1])
        qp_r = ranges(year_starts(qp, r"(?:JUNE|June|MAY|May) (20\d\d)"), len(qp))
        ms_r = ranges(year_starts(ms, r"MARKING SCHEME\s*\n\s*SUMMER (20\d\d)"), len(ms))
        for year in sorted(qp_r):
            yield (year, qp, *qp_r[year], ms, *ms_r[year])
    else:
        folder = ROOT / cfg["per_year"]
        for f in sorted(folder.glob("20[0-9][0-9].pdf")):
            year = int(f.stem)
            qp = fitz.open(f); ms = fitz.open(folder / f"{year}_MS.pdf")
            yield (year, qp, 0, len(qp), ms, 0, len(ms))

def apply_override(entry, ov):
    """text / msText replace the whole text; textReplace / msReplace are [old, new] pairs, each of
    which must be found, so a rebuild that changes the PDF text cannot silently skip a fix."""
    for key in ("text", "msText"):
        if key in ov:
            entry[key] = ov[key]
        for old, new in ov.get({"text": "textReplace", "msText": "msReplace"}[key], []):
            # white space in old matches any white space, as blank lines in the PDF text are not stable
            pat = re.compile(r"\s+".join(map(re.escape, old.split())))
            entry[key], n = pat.subn(lambda m: new, entry.get(key, ""), count=1)
            if not n:
                raise SystemExit(f"override for {entry['id']}: {old!r} not found in {key}")

def build(unit):
    cfg = UNITS[unit]
    img_dir = ROOT / "images" / unit
    topics_file = ROOT / "data" / f"{unit}_topics.json"
    tj = json.loads(topics_file.read_text()) if topics_file.exists() else {"spec": {}, "questions": {}}
    topics = {qid: [f"{n}. {tj['spec'][str(n)]}" for n in sorted(nums)]
              for qid, nums in tj["questions"].items()}
    # hand-typed text for questions whose PDF text is wrong for the marking prompt
    # (answers drawn as pictures, NOT bars the PDF text loses); the images are still the PDF's own
    ov_file = ROOT / "data" / f"{unit}_overrides.json"
    overrides = json.loads(ov_file.read_text()) if ov_file.exists() else {}
    data, report = [], []
    print(f"== {unit}")
    for year, qp, s, e, ms, ms_s, ms_e in papers(cfg):
        qs, cover = parse_qp(qp, year, s, e)
        mss, header = parse_ms(ms, ms_s, ms_e, len(qs))
        head_img = None
        if header:
            hp, a, b = header
            hb = content_box(ms[hp], a, b)
            if hb:
                head_img = render(ms[hp], hb)
        for q in qs:
            qid = f"{year}-Q{q['q']}"
            qimg = stitch([render(p, r) for p, r in q["pieces"]])
            entry = dict(id=qid, year=year, q=q["q"], marks=q["coverMarks"] or q["marks"],
                         topics=topics.get(qid, []), text=q["text"],
                         img=save(qimg, img_dir / str(year) / f"q{q['q']:02d}.webp"))
            m = mss.get(q["q"])
            if m and m["pieces"]:
                parts = [render(p, r) for p, r in m["pieces"]]
                if head_img is not None:
                    parts.insert(0, head_img)
                entry["msImg"] = save(stitch(parts), img_dir / str(year) / f"ms{q['q']:02d}.webp")
                entry["msText"] = m["text"]
            apply_override(entry, overrides.get(qid, {}))
            data.append(entry)
            flag = []
            text_marks = sum(int(n) for n in re.findall(r"\[(\d{1,2})\]\s*$", q["text"], re.M))
            if q["coverMarks"] is not None and q["coverMarks"] not in (q["marks"], text_marks):
                flag.append(f"marks on cover {q['coverMarks']} but [n] in question add to {q['marks']}")
            if not m or not m["pieces"]: flag.append("NO MARK SCHEME")
            if tj["questions"] and qid not in tj["questions"]: flag.append("no topic tags")
            if flag: report.append(f"{qid}: " + "; ".join(flag))
        tot = sum(cover.values()) or sum(q["marks"] for q in qs)
        print(f"{year}: {len(qs)} questions totalling {tot} marks, mark schemes found {len(mss)}")
    out = ROOT / "data" / f"{unit}.json"
    out.write_text(json.dumps(data, indent=1, ensure_ascii=False))
    # same data as a script, so the site also works when index.html is opened straight from disk
    out.with_suffix(".js").write_text("window.EXAM_DATA = window.EXAM_DATA || {};\n"
                                      f"window.EXAM_DATA.{unit} = " + json.dumps(data, ensure_ascii=False) + ";\n"
                                      # the unit's spec topics, so the analysis page can list topics never examined
                                      "window.EXAM_SPEC = window.EXAM_SPEC || {};\n"
                                      f"window.EXAM_SPEC.{unit} = " + json.dumps(tj["spec"], ensure_ascii=False) + ";\n")
    print(f"wrote {len(data)} questions to data/{unit}.json")
    print("\n".join(report) or "no problems flagged")

if __name__ == "__main__":
    for unit in (sys.argv[1:] or UNITS):
        build(unit)
