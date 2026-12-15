(function () {
  "use strict";

  /*
   * Deep links (for the revision site and anywhere else):
   *   index.html?unit=1                      a unit
   *   index.html?unit=1&topic=9              a specification topic in that unit
   *   index.html?unit=3&year=2019            one paper
   *   index.html?unit=1&q=binary+search      a search
   *   index.html?unit=4&id=2019-Q5           jump to one question
   *   index.html?unit=1&view=analysis        the topic analysis for a unit
   * The address bar keeps up with the filters, so any view can be copied and shared.
   */
  var UNITS = window.ExamPrompt.UNITS;
  var DATA = window.EXAM_DATA || {};
  var SPEC = window.EXAM_SPEC || {};
  // spec topics that a unit's written paper never examines
  var NOT_ON_PAPER = { "1": { "15": "Examined in Unit 2" } };

  var el = function (id) { return document.getElementById(id); };
  var fTopic = el("f-topic"), fYear = el("f-year"), fSearch = el("f-search"), fMine = el("f-mine");
  var list = el("list"), count = el("count"), tpl = el("card-tpl");
  var unit = "1", questions = [], view = "questions";
  var missingTopic = null;   // a linked topic number that has no past paper questions in this unit
  var topicNum = function (t) { return parseInt(t, 10) || 0; };   // topics are "N. Name" from the spec

  // ---- the student's own marks, saved in this browser only
  /*
   * localStorage "wjec-exambank.marks.v1" = { version: 1, marks: { "unit:id": entry } }
   * entry = { score, outOf, topics: [spec topic numbers], year, ts, attempts }
   * The revision site (same origin on github.io) reads this too, so keep the format stable.
   */
  var MARKS_KEY = "wjec-exambank.marks.v1";
  var myMarks = loadMarks();
  function storage() {
    try { var s = window.localStorage; s.setItem("__eb__", "1"); s.removeItem("__eb__"); return s; } catch (e) { return null; }
  }
  function loadMarks() {
    var s = storage(), out = {};
    if (!s) return out;
    try {
      var raw = JSON.parse(s.getItem(MARKS_KEY) || "{}");
      var m = raw && raw.marks;
      if (m && typeof m === "object") Object.keys(m).forEach(function (k) {
        var e = m[k];
        if (/^[134]:\d{4}-Q\d+$/.test(k) && e && isFinite(e.score) && isFinite(e.outOf) && e.outOf > 0 && e.score >= 0 && e.score <= e.outOf) {
          out[k] = { score: e.score, outOf: e.outOf, topics: (e.topics || []).filter(function (t) { return t > 0; }),
                     year: e.year || 0, ts: e.ts || 0, attempts: e.attempts || 1 };
        }
      });
    } catch (e) { /* corrupt: start again */ }
    return out;
  }
  function saveMarks() {
    var s = storage();
    if (!s) return false;
    try { s.setItem(MARKS_KEY, JSON.stringify({ version: 1, marks: myMarks })); return true; } catch (e) { return false; }
  }
  function markKey(q) { return unit + ":" + q.id; }
  function myMark(q) { return myMarks[markKey(q)] || null; }
  function setMyMark(q, score) {
    var key = markKey(q), old = myMarks[key];
    if (score === null) delete myMarks[key];
    else myMarks[key] = { score: score, outOf: q.marks, topics: q.topics.map(topicNum), year: q.year, ts: Date.now(),
                          attempts: (old ? old.attempts : 0) + 1 };
    return saveMarks();
  }
  function pct(score, outOf) { return Math.round(100 * score / outOf); }
  /** A plain-words band for a percentage, so the meter is never colour alone. */
  function scoreBand(p) { return p >= 70 ? "Strong" : p >= 50 ? "Secure" : p >= 30 ? "Developing" : "Needs work"; }
  function scoreClass(p) { return p >= 70 ? "s4" : p >= 50 ? "s3" : p >= 30 ? "s2" : "s1"; }

  // ---- unit switching
  function setUnit(u) {
    unit = UNITS[u] ? u : "1";
    questions = DATA[UNITS[unit].key] || [];
    document.querySelectorAll(".unit-btn").forEach(function (b) {
      b.classList.toggle("active", b.getAttribute("data-unit") === unit);
      b.setAttribute("aria-pressed", b.getAttribute("data-unit") === unit ? "true" : "false");
    });
    var years = {}, topics = {};
    questions.forEach(function (q) {
      years[q.year] = true;
      q.topics.forEach(function (t) { topics[t] = (topics[t] || 0) + 1; });
    });
    var ys = Object.keys(years).sort();
    el("unit-title").textContent = UNITS[unit].title;
    el("unit-intro").textContent = "Every past paper question from " + ys[0] + " to " + ys[ys.length - 1] +
      ", shown exactly as it appears on the WJEC paper, with the official WJEC mark scheme. Answer spaces have been removed.";
    document.title = UNITS[unit].label + " · WJEC Computer Science Exam Bank";

    fTopic.length = 1; fYear.length = 1;
    Object.keys(topics).sort(function (a, b) { return topicNum(a) - topicNum(b); }).forEach(function (t) {
      fTopic.add(new Option(t + " (" + topics[t] + ")", t));
    });
    ys.forEach(function (y) { fYear.add(new Option(y, y)); });
  }

  function topicByNumber(n) {
    for (var i = 1; i < fTopic.options.length; i++) {
      if (topicNum(fTopic.options[i].value) === n) return fTopic.options[i].value;
    }
    return "";
  }

  function matches(q) {
    if (fTopic.value && q.topics.indexOf(fTopic.value) < 0) return false;
    if (fYear.value && String(q.year) !== fYear.value) return false;
    if (fMine.value) {
      var mm = myMark(q);
      if (fMine.value === "todo" && mm) return false;
      if (fMine.value === "done" && !mm) return false;
      if (fMine.value === "low" && !(mm && mm.score * 2 < mm.outOf)) return false;
    }
    var s = fSearch.value.trim().toLowerCase();
    if (s && (q.text + " " + q.topics.join(" ")).toLowerCase().indexOf(s) < 0) return false;
    return true;
  }

  // ---- address bar
  function writeUrl(id) {
    var p = new URLSearchParams();
    p.set("unit", unit);
    if (view === "analysis" || view === "paper") {
      p.set("view", view);
      history.replaceState(null, "", "?" + p.toString());
      return;
    }
    if (fTopic.value) p.set("topic", topicNum(fTopic.value));
    if (fYear.value) p.set("year", fYear.value);
    if (fMine.value) p.set("mine", fMine.value);
    if (fSearch.value.trim()) p.set("q", fSearch.value.trim());
    if (id) p.set("id", id);
    history.replaceState(null, "", "?" + p.toString());
  }

  function readUrl() {
    var p = new URLSearchParams(location.search);
    setUnit(p.get("unit") || "1");
    fTopic.value = p.get("topic") ? topicByNumber(parseInt(p.get("topic"), 10)) : "";
    missingTopic = p.get("topic") && !fTopic.value ? p.get("topic") : null;
    fYear.value = fYear.querySelector('option[value="' + (p.get("year") || "") + '"]') ? (p.get("year") || "") : "";
    fSearch.value = p.get("q") || "";
    fMine.value = fMine.querySelector('option[value="' + (p.get("mine") || "") + '"]') ? (p.get("mine") || "") : "";
    setView(p.get("view") === "analysis" || p.get("view") === "paper" ? p.get("view") : "questions");
    var id = p.get("id");
    if (id && document.getElementById(id)) {
      var node = document.getElementById(id);
      node.scrollIntoView({ block: "start" });
      flash(node);
    }
  }

  // ---- cards
  function card(q) {
    var node = tpl.content.firstElementChild.cloneNode(true);
    node.id = q.id;
    var qid = node.querySelector(".qid");
    qid.textContent = q.year + " Question " + q.q;
    qid.title = "Copy a link to this question";
    qid.onclick = function () {
      writeUrl(q.id);
      copy(location.href);
    };
    node.querySelector(".marks").textContent = q.marks + (q.marks === 1 ? " mark" : " marks");
    var tags = node.querySelector(".tags");
    q.topics.forEach(function (t) {
      var b = document.createElement("button");
      b.type = "button"; b.className = "tag"; b.textContent = t;
      b.title = "Show all questions on " + t.replace(/^\d+\.\s*/, "");
      b.onclick = function () { fTopic.value = t; update(); window.scrollTo(0, 0); };
      tags.appendChild(b);
    });
    var img = node.querySelector(".q-img");
    img.src = q.img;
    img.alt = q.text;

    var ms = node.querySelector(".ms"), msBtn = node.querySelector(".ms-btn");
    msBtn.onclick = function () {
      if (ms.hidden) {
        var mi = ms.querySelector(".ms-img");
        if (!mi.getAttribute("src")) { mi.src = q.msImg; mi.alt = q.msText || "Mark scheme"; }
      }
      ms.hidden = !ms.hidden;
      msBtn.textContent = ms.hidden ? "Show mark scheme" : "Hide mark scheme";
    };

    // My mark: the student records what they scored (after marking against the scheme or with AI).
    var mineForm = node.querySelector(".my-mark"), mineIn = mineForm.querySelector("input"),
        mineStatus = node.querySelector(".my-mark-status"), mineClear = node.querySelector(".my-mark-clear");
    var inputId = "mine-" + q.id;
    mineIn.id = inputId; mineForm.querySelector("label").htmlFor = inputId;
    mineIn.max = q.marks;
    mineForm.querySelector(".out-of").textContent = "/ " + q.marks;
    function showMine(msg) {
      var m = myMark(q);
      node.classList.toggle("is-marked", !!m);
      mineClear.hidden = !m;
      if (m) {
        var p = pct(m.score, m.outOf);
        mineStatus.textContent = msg || ("Saved: " + m.score + "/" + m.outOf + " (" + p + "%)" +
          (m.attempts > 1 ? ", " + m.attempts + " attempts" : "") + ".");
        mineStatus.className = "my-mark-status " + scoreClass(p);
        if (document.activeElement !== mineIn) mineIn.value = m.score;
      } else {
        mineStatus.textContent = msg || "";
        mineStatus.className = "my-mark-status";
      }
    }
    mineForm.onsubmit = function (ev) {
      ev.preventDefault();
      var v = mineIn.value.trim(), n = Number(v);
      if (v === "" || !isFinite(n) || n < 0 || n > q.marks || Math.round(n) !== n) {
        mineStatus.textContent = "Enter a whole number from 0 to " + q.marks + ".";
        mineStatus.className = "my-mark-status error";
        return;
      }
      var ok = setMyMark(q, n);
      showMine(ok ? null : "Saved for now, but your browser is blocking storage, so it will be lost when you close the page.");
    };
    mineClear.onclick = function () { setMyMark(q, null); mineIn.value = ""; showMine("Mark cleared."); };
    showMine();

    var addBtn = node.querySelector(".paper-btn");
    function showAdd() {
      var on = builder.ids.indexOf(q.id) !== -1 && builder.unit === unit;
      var other = builder.ids.length && builder.unit !== unit;
      addBtn.textContent = on ? "✓ On my paper" : "Add to paper";
      addBtn.classList.toggle("on", on);
      addBtn.setAttribute("aria-pressed", on ? "true" : "false");
      addBtn.disabled = !!other;
      addBtn.title = other ? "Your paper is for " + UNITS[builder.unit].label + ". Clear it in Build a paper to start one for this unit." : "";
    }
    addBtn.onclick = function () { togglePaper(q); showAdd(); };
    showAdd();

    var marker = node.querySelector(".marker");
    node.querySelector(".mark-btn").onclick = function () {
      marker.hidden = !marker.hidden;
      if (!marker.hidden) marker.querySelector("textarea").focus();
    };
    var copied = node.querySelector(".copied");
    function say(text) {
      copied.textContent = text;
      clearTimeout(copied._t);
      copied._t = setTimeout(function () { copied.textContent = ""; }, 12000);
    }
    node.querySelector(".copy-btn").onclick = function () {
      var answer = marker.querySelector("textarea").value.trim();
      copy(markingPrompt(q, answer)).then(function (ok) {
        say(ok ? "Copied. Paste it into your AI assistant" + (answer ? "." : " and attach a photo of your answer.")
               : "Copy failed. Your browser blocked it.");
      });
    };
    photoPanel(q, node, marker, say);
    return node;
  }

  function render() {
    if (missingTopic) {
      list.textContent = "";
      count.textContent = "There are no past paper questions on topic " + missingTopic + " in " + UNITS[unit].label +
        ". Choose another topic above.";
      return;
    }
    var shown = questions.filter(matches);
    list.textContent = "";
    var frag = document.createDocumentFragment();
    shown.forEach(function (q) { frag.appendChild(card(q)); });
    list.appendChild(frag);
    var marks = shown.reduce(function (a, q) { return a + q.marks; }, 0);
    count.textContent = shown.length + " question" + (shown.length === 1 ? "" : "s") + ", " + marks + " marks";
  }

  function update() {
    missingTopic = null;
    if (view === "analysis") renderAnalysis(); else if (view === "paper") renderBuilder(); else render();
    writeUrl();
  }

  // ---- views
  function setView(v) {
    view = v;
    el("questions-view").hidden = v !== "questions";
    el("analysis-view").hidden = v !== "analysis";
    el("paper-view").hidden = v !== "paper";
    document.querySelectorAll(".view-btn").forEach(function (b) {
      var on = b.getAttribute("data-view") === v;
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    if (v === "analysis") renderAnalysis(); else if (v === "paper") renderBuilder(); else render();
  }

  // ---- topic analysis: how often each spec topic has been examined
  var anSort = el("an-sort"), anTable = el("an-table");

  function topicStats() {
    var years = [];
    questions.forEach(function (q) { if (years.indexOf(q.year) < 0) years.push(q.year); });
    years.sort();
    var spec = SPEC[UNITS[unit].key] || {};
    var rows = Object.keys(spec).map(function (n) {
      var name = n + ". " + spec[n];
      var r = { num: parseInt(n, 10), name: name, title: spec[n], byYear: {}, count: 0, total: 0, last: 0,
                note: (NOT_ON_PAPER[unit] || {})[n] || "", mine: { questions: 0, score: 0, outOf: 0 } };
      questions.forEach(function (q) {
        if (q.topics.indexOf(name) < 0) return;
        var m = myMark(q);
        if (m) { r.mine.questions++; r.mine.score += m.score; r.mine.outOf += m.outOf; }
        r.byYear[q.year] = (r.byYear[q.year] || 0) + q.marks;
        r.count += 1; r.total += q.marks;
        if (q.year > r.last) r.last = q.year;
      });
      r.papers = Object.keys(r.byYear).length;
      return r;
    });
    return { years: years, rows: rows };
  }

  function band(r, n) {
    if (r.note) return r.note;
    if (!r.papers) return "Not examined yet";
    if (r.papers === n) return "Every paper";
    if (r.papers >= n / 2) return "Most papers";
    if (r.papers > 2) return "Some papers";
    return "Rarely";
  }

  function heat(m) { return m >= 15 ? "h4" : m >= 10 ? "h3" : m >= 5 ? "h2" : "h1"; }

  function cell(tag, cls, text) {
    var c = document.createElement(tag);
    if (cls) c.className = cls;
    if (text !== undefined) c.textContent = text;
    return c;
  }

  function showQuestions(topic, year) {
    fTopic.value = topic;
    fYear.value = year ? String(year) : "";
    fSearch.value = "";
    setView("questions");
    writeUrl();
    window.scrollTo(0, 0);
  }

  function renderAnalysis() {
    var st = topicStats(), years = st.years, n = years.length, rows = st.rows.slice();
    var by = anSort.value;
    rows.sort(function (a, b) {
      if (!!a.note !== !!b.note) return a.note ? 1 : -1;          // topics not on this paper go last
      if (by === "papers") return b.papers - a.papers || b.total - a.total || a.num - b.num;
      if (by === "recent") return a.last - b.last || a.papers - b.papers || a.num - b.num;
      if (by === "spec") return a.num - b.num;
      if (by === "mine") {
        if (!a.mine.questions !== !b.mine.questions) return a.mine.questions ? -1 : 1;   // unmarked topics last
        return (a.mine.outOf ? a.mine.score / a.mine.outOf : 0) - (b.mine.outOf ? b.mine.score / b.mine.outOf : 0) || b.total - a.total;
      }
      return b.total - a.total || b.papers - a.papers || a.num - b.num;
    });
    var maxTotal = Math.max.apply(null, rows.map(function (r) { return r.total; }).concat([1]));

    anTable.textContent = "";
    var cap = cell("caption", "visually-hidden",
      "Marks on each specification topic in each " + UNITS[unit].label + " paper, " + years[0] + " to " + years[n - 1]);
    anTable.appendChild(cap);
    var head = cell("thead"), hr = cell("tr");
    hr.appendChild(cell("th", "an-topic", "Topic"));
    years.forEach(function (y) { var th = cell("th", "an-year", y); th.scope = "col"; hr.appendChild(th); });
    ["Papers", "Total marks", "Last set", "Your score"].forEach(function (t) { var th = cell("th", "an-num", t); th.scope = "col"; hr.appendChild(th); });
    hr.firstChild.scope = "col";
    head.appendChild(hr); anTable.appendChild(head);

    var body = cell("tbody");
    rows.forEach(function (r) {
      var tr = cell("tr", r.papers ? "" : "an-none");
      var th = cell("th", "an-topic"); th.scope = "row";
      if (r.count) {
        var b = cell("button", "an-link", r.name);
        b.type = "button";
        b.title = "Show all " + r.count + " questions on " + r.title;
        b.onclick = function () { showQuestions(r.name); };
        th.appendChild(b);
      } else {
        th.textContent = r.name;
      }
      tr.appendChild(th);
      years.forEach(function (y) {
        var m = r.byYear[y], td = cell("td", "an-cell");
        if (m) {
          var cb = cell("button", "an-heat " + heat(m), m);
          cb.type = "button";
          cb.title = r.title + ", " + y + ": " + m + " marks. Click to see the questions.";
          cb.setAttribute("aria-label", y + ": " + m + " marks");
          cb.onclick = function () { showQuestions(r.name, y); };
          td.appendChild(cb);
        } else {
          var e = cell("span", "an-empty", "–");
          e.setAttribute("aria-label", y + ": not examined");
          e.title = r.title + ", " + y + ": not examined";
          td.appendChild(e);
        }
        tr.appendChild(td);
      });
      var pc = cell("td", "an-num");
      pc.appendChild(cell("span", "an-papers", r.note ? "–" : r.papers + " of " + n));
      pc.appendChild(cell("span", "an-band", band(r, n)));
      tr.appendChild(pc);
      var tc = cell("td", "an-num an-total");
      var bar = cell("span", "an-bar"); bar.setAttribute("aria-hidden", "true");
      var fill = cell("span", "an-fill"); fill.style.width = (100 * r.total / maxTotal) + "%";
      bar.appendChild(fill);
      tc.appendChild(cell("span", "an-figure", r.total));
      tc.appendChild(bar);
      tr.appendChild(tc);
      tr.appendChild(cell("td", "an-num", r.last || "–"));
      tr.appendChild(scoreCell(r));
      body.appendChild(tr);
    });
    anTable.appendChild(body);
    renderMySummary();
    count.textContent = "";
  }
  /** The "Your score" meter: marks scored on this topic's questions the student has marked. */
  function scoreCell(r) {
    var td = cell("td", "an-num an-mine");
    if (r.note) { td.textContent = "–"; return td; }
    if (!r.mine.questions) {
      var none = cell("span", "an-empty", "Not tried");
      none.title = "Record your marks on " + r.title + " questions to see your score";
      td.appendChild(none);
      return td;
    }
    var p = pct(r.mine.score, r.mine.outOf);
    td.appendChild(cell("span", "an-figure", p + "%"));
    var meter = cell("span", "meter"); meter.setAttribute("aria-hidden", "true");
    var fill = cell("span", "meter-fill " + scoreClass(p)); fill.style.width = p + "%";
    meter.appendChild(fill);
    td.appendChild(meter);
    td.appendChild(cell("span", "an-band", scoreBand(p) + " · " + r.mine.questions + " question" + (r.mine.questions === 1 ? "" : "s")));
    td.title = r.title + ": " + r.mine.score + " of " + r.mine.outOf + " marks on " + r.mine.questions + " question" +
      (r.mine.questions === 1 ? "" : "s") + " you have marked" + (r.mine.questions < 3 ? ". Mark a few more for a fairer picture." : ".");
    return td;
  }

  function renderMySummary() {
    var box = el("my-summary"), done = questions.filter(myMark);
    box.textContent = "";
    if (!done.length) {
      box.appendChild(cell("p", "", "Your score: when you mark a question (yourself with the mark scheme, or with the AI marking prompt), enter your mark under it. " +
        "Your score on each topic then appears in the last column, so you can see where you are strong and where you lose marks."));
      return;
    }
    var sc = 0, of = 0;
    done.forEach(function (q) { var m = myMark(q); sc += m.score; of += m.outOf; });
    var p = pct(sc, of);
    var line = cell("p");
    line.appendChild(cell("strong", "", "Your marks so far in " + UNITS[unit].label + ": "));
    line.appendChild(document.createTextNode(sc + " out of " + of + " (" + p + "%, " + scoreBand(p).toLowerCase() + ") on " +
      done.length + " of " + questions.length + " questions. "));
    var low = cell("button", "linkish", "Show questions where I scored under half");
    low.type = "button";
    low.onclick = function () { fTopic.value = ""; fYear.value = ""; fSearch.value = ""; fMine.value = "low"; setView("questions"); writeUrl(); window.scrollTo(0, 0); };
    line.appendChild(low);
    box.appendChild(line);
    var clear = cell("button", "linkish danger", "Clear all my marks for " + UNITS[unit].label);
    clear.type = "button";
    clear.onclick = function () {
      if (!window.confirm("Delete every mark you have recorded for " + UNITS[unit].label + " on this device?")) return;
      Object.keys(myMarks).forEach(function (k) { if (k.indexOf(unit + ":") === 0) delete myMarks[k]; });
      saveMarks();
      renderAnalysis();
    };
    box.appendChild(clear);
  }

  anSort.onchange = renderAnalysis;
  document.querySelectorAll(".view-btn").forEach(function (b) {
    b.onclick = function () { setView(b.getAttribute("data-view")); writeUrl(); };
  });

  // ---- photos of a handwritten answer (kept in memory only, per question, until the page closes)
  var photoStore = {};

  function photoPanel(q, node, marker, say) {
    var P = window.ExamPhotos;
    var key = unit + ":" + q.id;
    var st = photoStore[key] || (photoStore[key] = { photos: [], includeQ: false });
    var input = marker.querySelector(".photo-add input"), list = marker.querySelector(".photo-list");
    var qBox = marker.querySelector(".photo-q"), qCheck = qBox.querySelector("input");
    var err = marker.querySelector(".photo-error");
    var copyBtn = marker.querySelector(".copy-btn"), goBtn = marker.querySelector(".photo-go"), shareBtn = marker.querySelector(".photo-share");
    var canShare = !!(navigator.canShare && window.File);
    input.id = "photos-" + q.id;
    qCheck.checked = st.includeQ;
    qCheck.onchange = function () { st.includeQ = qCheck.checked; };

    function btn(text, label, fn) {
      var b = document.createElement("button");
      b.type = "button"; b.className = "photo-btn"; b.textContent = text; b.setAttribute("aria-label", label); b.title = label;
      b.onclick = fn;
      return b;
    }
    function draw() {
      list.textContent = "";
      st.photos.forEach(function (p, i) {
        var li = document.createElement("li");
        li.className = "photo-item";
        var t = P.thumbnail(p, 96); t.setAttribute("aria-hidden", "true");
        li.appendChild(t);
        var name = document.createElement("span"); name.className = "photo-name"; name.textContent = "Photo " + (i + 1);
        li.appendChild(name);
        var tools = document.createElement("span"); tools.className = "photo-tools";
        if (i > 0) tools.appendChild(btn("↑", "Move photo " + (i + 1) + " up", function () { move(i, -1); }));
        if (i < st.photos.length - 1) tools.appendChild(btn("↓", "Move photo " + (i + 1) + " down", function () { move(i, 1); }));
        tools.appendChild(btn("⟳", "Rotate photo " + (i + 1), function () { p.rot = (p.rot + 90) % 360; draw(); }));
        tools.appendChild(btn("✕", "Remove photo " + (i + 1), function () { st.photos.splice(i, 1); draw(); }));
        li.appendChild(tools);
        list.appendChild(li);
      });
      var has = st.photos.length > 0;
      qBox.hidden = !has;
      copyBtn.hidden = has;
      goBtn.hidden = !has;
      shareBtn.hidden = !has || !canShare;
    }
    function move(i, d) {
      var p = st.photos.splice(i, 1)[0];
      st.photos.splice(i + d, 0, p);
      draw();
    }
    input.onchange = function () {
      var files = Array.prototype.slice.call(input.files);
      input.value = "";
      err.textContent = "";
      var room = P.MAX_PHOTOS - st.photos.length;
      if (files.length > room) { err.textContent = "You can add up to " + P.MAX_PHOTOS + " photos."; files = files.slice(0, Math.max(0, room)); }
      Promise.all(files.map(function (f) {
        return P.loadFile(f).then(function (pic) { pic.rot = 0; return pic; }, function (e) { err.textContent = e.message; return null; });
      })).then(function (pics) {
        pics.forEach(function (pic) { if (pic) st.photos.push(pic); });
        draw();
      });
    };

    /** The prompt, then the image(s): resolves to { prompt, files: [File] }. */
    function build() {
      var parts = [];
      var withQ = st.includeQ;
      var start = withQ ? P.loadUrl(q.img).then(function (pic) {
        pic.rot = 0; parts.push({ picture: pic, label: "Question: " + q.year + " Question " + q.q, maxWidth: 1000 });
      }, function () { withQ = false; }) : Promise.resolve();
      return start.then(function () {
        st.photos.forEach(function (p, i) { parts.push({ picture: p, label: "Student's answer, photo " + (i + 1) + " of " + st.photos.length }); });
        return P.combine(parts);
      }).then(function (images) {
        var base = "unit" + unit + "-" + q.id + "-answer";
        var files = images.map(function (im, i) {
          var name = base + (images.length > 1 ? "-" + (i + 1) + "-of-" + images.length : "") + ".jpg";
          return new File([im.blob], name, { type: "image/jpeg" });
        });
        var answer = marker.querySelector("textarea").value.trim();
        return { files: files, prompt: markingPrompt(q, answer, { photos: st.photos.length, question: withQ }) };
      });
    }

    goBtn.onclick = function () {
      // Copy straight away (the browser only allows it right after the click), then make the image.
      var answer = marker.querySelector("textarea").value.trim();
      var n = st.photos.length;
      var copying = copy(markingPrompt(q, answer, { photos: n, question: st.includeQ }));
      say("Making the image…");
      build().then(function (out) {
        out.files.forEach(function (f, i) {
          setTimeout(function () {
            var a = document.createElement("a");
            a.href = URL.createObjectURL(f); a.download = f.name;
            document.body.appendChild(a); a.click();
            setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
          }, i * 400);
        });
        copying.then(function (ok) {
          var many = out.files.length > 1;
          say((ok ? "Prompt copied, and " : "The prompt could not be copied (your browser blocked it). ") +
            (many ? out.files.length + " images downloaded (split up so your writing stays sharp). " : "image downloaded: " + out.files[0].name + ". ") +
            "Paste the prompt into your AI assistant and attach the image" + (many ? "s in order." : "."));
        });
      }).catch(function (e) { say(e.message); });
    };

    shareBtn.onclick = function () {
      say("Making the image…");
      build().then(function (out) {
        var data = { files: out.files, text: out.prompt, title: q.year + " Question " + q.q };
        if (!navigator.canShare(data)) { delete data.text; }
        if (!navigator.canShare(data)) { say("Your device can’t share these files. Use Copy prompt and download image instead."); return null; }
        copy(out.prompt);
        return navigator.share(data).then(function () {
          say("Shared. If the prompt didn’t come through, paste it: it is also copied.");
        });
      }).catch(function (e) { if (e && e.name !== "AbortError") say("Sharing didn’t work. Use Copy prompt and download image instead."); else say(""); });
    };

    draw();
  }

  // ---- building a practice paper (teacher), saved in this browser
  var BUILDER_KEY = "wjec-exambank.builder.v1";
  var builder = (function () {
    var s = storage(), b = null;
    try { b = s && JSON.parse(s.getItem(BUILDER_KEY)); } catch (e) { b = null; }
    if (!b || !UNITS[b.unit] || !Array.isArray(b.ids)) b = { unit: "1", ids: [], title: "", minutes: null };
    return b;
  })();
  function saveBuilder() { var s = storage(); if (s) try { s.setItem(BUILDER_KEY, JSON.stringify(builder)); } catch (e) { /* ignore */ } paperCount(); }
  function paperCount() { el("paper-count").textContent = builder.ids.length ? " (" + builder.ids.length + ")" : ""; }
  function togglePaper(q) {
    if (builder.ids.length && builder.unit !== unit) return;
    builder.unit = unit;
    var i = builder.ids.indexOf(q.id);
    if (i === -1) builder.ids.push(q.id); else builder.ids.splice(i, 1);
    saveBuilder();
  }
  function builderQuestions() {
    var all = DATA[UNITS[builder.unit].key] || [], byId = {};
    all.forEach(function (q) { byId[q.id] = q; });
    return builder.ids.map(function (id) { return byId[id]; }).filter(Boolean);
  }
  function paperLink(mode) {
    var p = new URLSearchParams();
    p.set("u", builder.unit); p.set("q", builder.ids.join(","));
    p.set("t", builder.title.trim() || "Practice paper");
    if (builder.minutes) p.set("m", String(builder.minutes));
    if (mode) p.set("mode", mode);
    return new URL("paper.html?" + p.toString(), location.href).href;
  }

  function renderBuilder() {
    var box = el("paper-builder");
    box.textContent = "";
    var qs = builderQuestions();
    var total = qs.reduce(function (n, q) { return n + q.marks; }, 0);
    if (!qs.length) {
      box.appendChild(cell("p", "", "Your paper is empty. In Questions, use the topic and year filters to find questions, and press “Add to paper” on each one you want. They are added in the order you choose, and you can reorder them here."));
      return;
    }
    if (builder.unit !== unit) box.appendChild(cell("p", "caution", "This paper is for " + UNITS[builder.unit].label + ". Switch to that unit to add more questions."));
    var suggested = Math.round(total * 1.25 / 5) * 5 || 5;
    var form = cell("div", "builder-form");
    var title = cell("input"); title.type = "text"; title.id = "paper-title"; title.maxLength = 60; title.value = builder.title;
    title.placeholder = UNITS[builder.unit].label + " practice paper";
    title.oninput = function () { builder.title = title.value; saveBuilder(); links(); };
    var mins = cell("input"); mins.type = "number"; mins.id = "paper-minutes"; mins.min = 0; mins.max = 600; mins.step = 5;
    mins.value = builder.minutes == null ? suggested : builder.minutes;
    if (builder.minutes == null) { builder.minutes = suggested; saveBuilder(); }
    mins.oninput = function () { builder.minutes = Math.max(0, Math.min(600, parseInt(mins.value, 10) || 0)); saveBuilder(); links(); };
    var l1 = cell("label", "", "Title"); l1.htmlFor = "paper-title";
    var l2 = cell("label", "", "Time in minutes (0 for no timer)"); l2.htmlFor = "paper-minutes";
    form.appendChild(cell("div", "field")); form.lastChild.appendChild(l1); form.lastChild.appendChild(title);
    form.appendChild(cell("div", "field")); form.lastChild.appendChild(l2); form.lastChild.appendChild(mins);
    box.appendChild(form);
    box.appendChild(cell("p", "note", UNITS[builder.unit].label + " · " + qs.length + " question" + (qs.length === 1 ? "" : "s") + " · " + total + " marks. " +
      "The suggested time is about 1¼ minutes a mark; change it to suit."));

    var ol = cell("ol", "builder-list");
    qs.forEach(function (q, i) {
      var li = cell("li", "builder-item");
      li.appendChild(cell("span", "builder-name", "Question " + (i + 1) + ": " + q.year + " Question " + q.q + " · " + q.marks + " marks · " +
        q.topics.map(function (t) { return t.replace(/^\d+\.\s*/, ""); }).join(", ")));
      var tools = cell("span", "photo-tools");
      function tool(text, label, fn) { var b = cell("button", "photo-btn", text); b.type = "button"; b.setAttribute("aria-label", label); b.title = label; b.onclick = fn; tools.appendChild(b); }
      if (i > 0) tool("↑", "Move question " + (i + 1) + " up", function () { builder.ids.splice(i - 1, 0, builder.ids.splice(i, 1)[0]); saveBuilder(); renderBuilder(); });
      if (i < qs.length - 1) tool("↓", "Move question " + (i + 1) + " down", function () { builder.ids.splice(i + 1, 0, builder.ids.splice(i, 1)[0]); saveBuilder(); renderBuilder(); });
      tool("✕", "Remove question " + (i + 1), function () { builder.ids.splice(i, 1); saveBuilder(); renderBuilder(); });
      li.appendChild(tools);
      ol.appendChild(li);
    });
    box.appendChild(ol);

    var linkBox = cell("div", "builder-links");
    box.appendChild(linkBox);
    function links() {
      linkBox.textContent = "";
      var msg = cell("span", "copied"); msg.setAttribute("aria-live", "polite");
      var row = cell("div", "actions");
      var c1 = cell("button", "btn", "Copy student link"); c1.type = "button";
      c1.onclick = function () { copy(paperLink()).then(function (ok) { msg.textContent = ok ? "Copied. Paste it into your Teams assignment." : "Copy failed."; }); };
      var a1 = cell("a", "btn ghost", "Preview as a student"); a1.href = paperLink(); a1.target = "_blank"; a1.rel = "noopener";
      var a2 = cell("a", "btn ghost", "Open the marking page"); a2.href = paperLink("mark"); a2.target = "_blank"; a2.rel = "noopener";
      row.appendChild(c1); row.appendChild(a1); row.appendChild(a2); row.appendChild(msg);
      linkBox.appendChild(row);
      linkBox.appendChild(cell("p", "note", "The paper is stored in the link itself, so nothing is saved online. Keep the marking page link (bookmark it): it has the print buttons for the paper and the mark scheme."));
    }
    links();
    var clear = cell("button", "linkish danger", "Clear this paper and start a new one"); clear.type = "button";
    clear.onclick = function () {
      if (!window.confirm("Remove every question from this paper? Links you have already shared still work.")) return;
      builder = { unit: unit, ids: [], title: "", minutes: null }; saveBuilder(); renderBuilder();
    };
    box.appendChild(clear);
  }

  // ---- marks returned by the teacher as a results code (see paper.js)
  function addTeacherMarks(text) {
    var m = /EXAMBANK-RESULTS:([A-Za-z0-9_-]+)/.exec(String(text || ""));
    if (!m) return { ok: false, message: "No results code found. Copy the whole line that starts with EXAMBANK-RESULTS: from your teacher’s feedback." };
    var r;
    try {
      var b64 = m[1].replace(/-/g, "+").replace(/_/g, "/");
      r = JSON.parse(decodeURIComponent(escape(atob(b64 + "===".slice((b64.length + 3) % 4)))));
    } catch (e) { r = null; }
    if (!r || !UNITS[r.u] || !Array.isArray(r.q) || !Array.isArray(r.s) || r.q.length !== r.s.length) {
      return { ok: false, message: "That results code is damaged. Copy it again from your teacher’s feedback." };
    }
    var byId = {}; (DATA[UNITS[r.u].key] || []).forEach(function (q) { byId[q.id] = q; });
    var added = 0, score = 0, outOf = 0;
    r.q.forEach(function (id, i) {
      var q = byId[id], s = r.s[i];
      if (!q || typeof s !== "number" || !isFinite(s) || s < 0) return;
      s = Math.min(Math.round(s), q.marks);
      var key = r.u + ":" + id, old = myMarks[key];
      myMarks[key] = { score: s, outOf: q.marks, topics: q.topics.map(topicNum), year: q.year, ts: Date.now(), attempts: (old ? old.attempts : 0) + 1 };
      added++; score += s; outOf += q.marks;
    });
    if (!added) return { ok: false, message: "None of the questions in that code are in the exam bank." };
    var ok = saveMarks();
    return { ok: true, message: "Added your marks for " + added + " question" + (added === 1 ? "" : "s") + " from “" + String(r.t || "your paper").slice(0, 60) + "”: " +
      score + "/" + outOf + " (" + pct(score, outOf) + "%)." + (ok ? " They now count towards Your score in Topic analysis." : " Your browser is blocking storage, so they won’t be kept.") };
  }
  (function () {
    var dlg = el("results-dialog"), ta = el("results-code"), msg = el("results-msg");
    el("results-open").onclick = function () { msg.textContent = ""; ta.value = ""; if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", ""); ta.focus(); };
    el("results-close").onclick = function () { if (dlg.close) dlg.close(); else dlg.removeAttribute("open"); };
    el("results-add").onclick = function () {
      var res = addTeacherMarks(ta.value);
      msg.textContent = res.message;
      msg.className = res.ok ? "copied" : "photo-error";
      if (res.ok) { ta.value = ""; if (view === "analysis") renderAnalysis(); else if (view === "questions") render(); }
    };
  })();
  paperCount();

  // ---- AI marking prompt (shared with papers: prompt.js)
  function markingPrompt(q, answer, photo) { return window.ExamPrompt.single(q, unit, answer, photo); }

  function copy(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return fallback(text); });
    }
    return Promise.resolve(fallback(text));
  }
  function fallback(text) {
    var ta = document.createElement("textarea");
    ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select();
    var ok = false;
    try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }

  function flash(node) {
    node.classList.add("flash");
    setTimeout(function () { node.classList.remove("flash"); }, 1500);
  }

  // ---- random question
  el("random-btn").onclick = function () {
    var pool = questions.filter(matches);
    if (!pool.length) return;
    var q = pool[Math.floor(Math.random() * pool.length)];
    var node = document.getElementById(q.id);
    node.scrollIntoView({ behavior: "smooth", block: "start" });
    flash(node);
  };

  document.querySelectorAll(".unit-btn").forEach(function (b) {
    b.onclick = function () {
      setUnit(b.getAttribute("data-unit"));
      fSearch.value = "";
      update();
    };
  });
  [fTopic, fYear, fMine].forEach(function (s) { s.onchange = update; });
  var timer;
  fSearch.oninput = function () { clearTimeout(timer); timer = setTimeout(update, 150); };
  readUrl();
})();
