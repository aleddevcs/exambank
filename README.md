# WJEC Computer Science Exam Bank

One site for past paper questions and mark schemes, sorted by topic.

- `index.html`, `style.css`, `app.js`: the site. Open `index.html` in a browser, or host the folder (Netlify, Cloudflare Pages, GitHub Pages).
- `data/unit1.json` (and `data/unit1.js`, the same data for the page): every Unit 1 question with its year, number, marks, topics, text and image paths.
- `data/unit1_topics.json`: the Unit 1 topic list from the WJEC specification (pages 9 to 17) and the spec topic numbers for each question. Edit this to change a question's topics, then rebuild.
- `images/unit1/<year>/qNN.webp` and `msNN.webp`: each question and its mark scheme, cropped from the WJEC PDFs.
- `source/`: the original WJEC PDFs (`unit1`, `unit3`, `unit4`).
- `legacy/`: the old single-file pages. Units 3 and 4 are still served from here.

## Rebuilding Unit 1

```bash
pip install pymupdf pillow
python3 scripts/build_unit1.py
```

The script checks that every paper adds up to 100 marks, that each question's marks match the paper's cover page, and that every question has a mark scheme.
