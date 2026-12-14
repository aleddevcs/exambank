# WJEC Computer Science Exam Bank

One site for past paper questions and mark schemes, sorted by topic.

- `index.html`, `style.css`, `app.js`: the site. Open `index.html` in a browser, or host the folder (Netlify, Cloudflare Pages, GitHub Pages).
- `data/unitN.json` (and `data/unitN.js`, the same data for the page): every question in Units 1, 3 and 4 with its year, number, marks, topics, text and image paths.
- `data/unitN_topics.json`: that unit's topic list from the WJEC specification and the spec topic numbers for each question. Edit this to change a question's topics, then rebuild.
- `data/unitN_overrides.json`: hand-typed corrections to the text that goes into the AI marking prompt, for questions where the PDF text is wrong: answers drawn as pictures (diagrams, truth tables, equations) and NOT bars the PDF text loses. `text`/`msText` replace the whole text; `textReplace`/`msReplace` are `[old, new]` pairs. The build stops if an `old` is no longer found, so a fix can't be skipped silently.
- `images/unitN/<year>/qNN.webp` and `msNN.webp`: each question and its mark scheme, cropped from the WJEC PDFs.
- `source/`: the original WJEC PDFs (`unit1`, `unit3`, `unit4`).
- `legacy/`: the old single-file pages, kept for reference only.

## Topic analysis

The **Topic analysis** view shows, for each spec topic, the marks it had in every past paper, how many papers it appeared on, its total marks and when it was last set. Click a figure to open those questions. It describes past papers only; it doesn't predict the next one.

## Linking to the exam bank

The page reads its filters from the address, so other sites can link straight to a view:

| Link | Opens |
| --- | --- |
| `index.html?unit=1` | AS Unit 1 |
| `index.html?unit=1&topic=9` | Unit 1, spec topic 9 (Algorithms and programs) |
| `index.html?unit=3&year=2019` | the 2019 Unit 3 paper |
| `index.html?unit=4&q=biometric` | Unit 4 questions mentioning "biometric" |
| `index.html?unit=4&id=2019-Q5` | Unit 4, 2019 Question 5 |
| `index.html?unit=1&view=analysis` | the topic analysis for Unit 1 |

Topic numbers are the specification's topic numbers for that unit. The address bar updates as filters change, and clicking a question's title copies a link to it.

## Rebuilding

```bash
pip install pymupdf pillow
python3 scripts/build.py            # all units
python3 scripts/build.py unit3      # one unit
```

The script checks that every paper adds up to 100 marks, that each question's marks match the paper's cover page where there is one, that every question has a mark scheme and that every question has topic tags.

The prompt text writes a Boolean NOT bar as `NOT A` or `NOT(A + B)`. The build finds bars drawn over letters in the PDFs and inserts these for you; it prints `could not place NOT bars in: ...` when it can't, and those questions are covered in the overrides file.
