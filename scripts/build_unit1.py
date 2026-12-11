"""Build Unit 1 question bank data from the combined WJEC PDFs.

For every question it crops the exact question (without the blank answer lines)
and the exact mark scheme rows from the PDFs, saves them as WebP images, and
writes data/unit1.json with the extracted text, marks and image paths.

Run from the repo root:  python3 scripts/build_unit1.py
Needs: pip install pymupdf pillow
"""
import io, json, re, sys
from pathlib import Path
import pymupdf as fitz
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
QP_PDF = ROOT / "source/unit1/Unit 1 - All.pdf"
MS_PDF = ROOT / "source/unit1/Unit 1 - All - MS.pdf"
IMG_DIR = ROOT / "images/unit1"
OUT = ROOT / "data/unit1.json"
TOPICS = ROOT / "data/unit1_topics.json"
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
                texts.append(page.get_text("text", clip=rect, sort=True))
        text = clean("\n".join(texts))
        marks = 0
        for page, rect in pieces:   # mark allocations sit in the right margin
            for r, t in lines_of(page):
                mm = re.fullmatch(r"\s*\[(\d{1,2})\]\s*", t)
                if mm and r.x0 > 470 and rect.y0 <= r.y0 < rect.y1:
                    marks += int(mm.group(1))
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

def parse_ms(doc, start, end, nq):
    found, cur = [], 0
    header = None
    colx = None                                   # x position of the question-number column
    for pn in range(start, end):
        page = doc[pn]
        for q, y, x in ms_labels(page):
            if colx is None and q == 1:
                colx = x
            if colx is None or abs(x - colx) > 12:
                continue                          # e.g. line numbers inside code answers
            if q == cur + 1 and q <= nq:
                found.append((q, pn, row_top(page, y))); cur = q
        if header is None and found:
            # header row: line saying Q / Question / Number above first label
            for r, t in lines_of(page):
                if MS_HEADER.match(t) and r.x0 < 110 and r.y0 < found[0][2]:
                    header = (pn, row_top(page, r.y0), row_bottom(page, r.y1 - 2))
    result = {}
    for k, (q, pn, y) in enumerate(found):
        nxt = found[k + 1] if k + 1 < len(found) else (None, end - 1, MS_BOTTOM + 1)
        pieces, texts = [], []
        for p in range(pn, nxt[1] + 1):
            page = doc[p]
            y0 = y if p == pn else MS_TOP
            if p != pn:
                for r, t in lines_of(page):
                    if MS_HEADER.match(t) and r.x0 < 110:
                        y0 = max(y0, r.y1 + 4)        # skip the repeated table header
            y1 = nxt[2] + 1.2 if p == nxt[1] and nxt[0] else MS_BOTTOM
            if y1 - y0 < 5:
                continue
            box = content_box(page, y0, y1)
            if box is None or box.height < 6:
                continue
            pieces.append((page, box))
            texts.append(page.get_text("text", clip=box, sort=True))
        result[q] = dict(pieces=pieces, text=clean("\n".join(texts)))
    return result, header

# ---------------------------------------------------------------- main
def main():
    qp = fitz.open(QP_PDF); ms = fitz.open(MS_PDF)
    qp_r = ranges(year_starts(qp, r"(?:JUNE|June|MAY|May) (20\d\d)"), len(qp))
    ms_r = ranges([(y, i) for y, i in year_starts(ms, r"MARKING SCHEME\s*\n\s*SUMMER (20\d\d)")], len(ms))
    tj = json.loads(TOPICS.read_text()) if TOPICS.exists() else {"spec": {}, "questions": {}}
    topics = {qid: [f"{n}. {tj['spec'][str(n)]}" for n in sorted(nums)]
              for qid, nums in tj["questions"].items()}
    data, report = [], []
    for year, (s, e) in sorted(qp_r.items()):
        qs, cover = parse_qp(qp, year, s, e)
        mss, header = parse_ms(ms, *ms_r[year], len(qs))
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
                         img=save(qimg, IMG_DIR / str(year) / f"q{q['q']:02d}.webp"))
            m = mss.get(q["q"])
            if m and m["pieces"]:
                parts = [render(p, r) for p, r in m["pieces"]]
                if head_img is not None:
                    parts.insert(0, head_img)
                entry["msImg"] = save(stitch(parts), IMG_DIR / str(year) / f"ms{q['q']:02d}.webp")
                entry["msText"] = m["text"]
            data.append(entry)
            flag = []
            text_marks = sum(int(n) for n in re.findall(r"\[(\d{1,2})\]\s*$", q["text"], re.M))
            if q["coverMarks"] is not None and q["coverMarks"] not in (q["marks"], text_marks):
                flag.append(f"marks on cover {q['coverMarks']} but [n] in question add to {q['marks']}")
            if not m or not m["pieces"]: flag.append("NO MARK SCHEME")
            if flag: report.append(f"{qid}: " + "; ".join(flag))
        tot = sum(cover.values()) or sum(q["marks"] for q in qs)
        print(f"{year}: {len(qs)} questions totalling {tot} marks, "
              f"mark schemes found {len(mss)}")
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(json.dumps(data, indent=1, ensure_ascii=False))
    # same data as a script, so the site also works when index.html is opened straight from disk
    OUT.with_suffix(".js").write_text("window.EXAM_DATA = window.EXAM_DATA || {};\n"
                                      "window.EXAM_DATA.unit1 = " + json.dumps(data, ensure_ascii=False) + ";\n")
    print(f"wrote {len(data)} questions to {OUT.relative_to(ROOT)}")
    print("\n".join(report) or "no problems flagged")

if __name__ == "__main__":
    main()
