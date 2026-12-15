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

## Photos of a handwritten answer

In **Mark my answer**, students can add photos of an answer written on paper (up to 8). They can reorder,
rotate and remove them. **Copy prompt and download image** copies the marking prompt and downloads the photos as
a labelled JPEG to attach in any AI assistant (tested with Google AI Mode). On phones that support it,
**Share to an app** sends the image and prompt straight to an app.

- Everything happens in the browser (`photos.js`): nothing is uploaded, and the photos are kept only while the
  page is open. Re-saving the photos removes their hidden data, including GPS location.
- Images are 1400 pixels wide. A new image starts at about one page tall (3000 pixels), because AI tools
  shrink large images and small handwriting would become unreadable; a two-page answer gives two images, and
  the prompt tells the AI to read them in order.
- **Also include the question picture** (off by default) puts the question above the first photo, for answers
  drawn on a diagram or table. The prompt already contains the question's wording.

## Boolean simplification prompts

For the questions that ask students to simplify a Boolean expression (Logical operations in Units 1 and 3), the
marking prompt adds WJEC's rule: a correct final expression reached by valid steps gets full marks, however
many lines the student used, because several simplifications can be done in one line. Marks per step are only
for answers that end up wrong. Working must still be shown, a truth table alone gets no credit, and any law the
question requires (such as De Morgan's) must be used. This follows the published mark schemes ("may use more or
fewer rules and correctly arrive at the answer – award full marks", "may award many marks for each line").

## My marks

Under each question students can enter the mark they got (after checking against the mark scheme, or with the AI
marking prompt, which now ends with a `Total: X/N` line). Then:

- the **My marks** filter shows questions not marked yet, marked, or scored under half;
- the topic analysis gains a **Your score** column: the marks scored on each topic's marked questions as a
  percentage, with a meter and a band (Strong 70%+, Secure 50–69%, Developing 30–49%, Needs work under 30%),
  plus a **My weakest first** sort and an overall summary for the unit.

Marks are saved in the browser's `localStorage` (key `wjec-exambank.marks.v1`) on that device only. Nothing is
sent anywhere. The revision site is served from the same address (`aleddevcs.github.io`), so it reads these
marks too; keep the format below stable:

```json
{ "version": 1, "marks": { "1:2016-Q1": { "score": 5, "outOf": 7, "topics": [9], "year": 2016, "ts": 0, "attempts": 1 } } }
```

## Practice papers (for teachers)

**Build a paper** lets a teacher pick questions from one unit ("Add to paper" on each question), put them in order, set a title and a time, and copy a link to `paper.html`. The whole paper is in the link, so nothing is stored online.

- **Students** open the link, type their name and start. A timer counts down to give an exam feel but never stops them: when time is up it shows how far over they are. Typed answers are saved in the browser as they go; photos of handwritten work can be added to each question. "Hand in" downloads one answers file (`.json`) to attach to the Teams assignment. Students can also print the paper and hand in photos of their written pages instead.
- **The teacher** opens the marking link (the builder's "Open the marking page", which is the student link plus `&mode=mark`). It prints the paper and the mark scheme, and reads the answers files, either one by one or as the Student Work zip from the class team's SharePoint. Each student gets one **anonymous** prompt for the whole paper ("Candidate 1", never their name) plus their photos as numbered images. A whole paper's prompt is long (25,000–43,000 characters for a full past paper), more than many AI chat boxes accept, so it downloads as a text file to attach, and the button copies a short instruction to paste with it. Copying the prompt is still there for short papers. Paste the AI's reply back and the marks are read from its `MARKS` list; check them, then "Copy results for Teams" and paste into that student's feedback. There is a class results table with a CSV download.
- **Results back to students**: the copied results end with an `EXAMBANK-RESULTS:` code. A student pastes it into "Add marks from my teacher" and the marks are added to My marks, so they count in Topic analysis and on the revision site.

Files: `prompt.js` (all marking prompts, shared), `paper.html`/`paper.js` (sitting and marking), `zip.js` (reads the Teams zip).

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
| `index.html?unit=1&mine=low` | Unit 1 questions where the student scored under half (`todo`, `done` also work) |

Topic numbers are the specification's topic numbers for that unit. The address bar updates as filters change, and clicking a question's title copies a link to it.

## Rebuilding

```bash
pip install pymupdf pillow
python3 scripts/build.py            # all units
python3 scripts/build.py unit3      # one unit
```

The script checks that every paper adds up to 100 marks, that each question's marks match the paper's cover page where there is one, that every question has a mark scheme and that every question has topic tags.

The prompt text writes a Boolean NOT bar as `NOT A` or `NOT(A + B)`. The build finds bars drawn over letters in the PDFs and inserts these for you; it prints `could not place NOT bars in: ...` when it can't, and those questions are covered in the overrides file.
