/*
 * Practice papers built from the exam bank.
 *
 * A paper lives entirely in its link: paper.html?u=1&q=2019-Q5,2022-Q9&t=Title&m=60
 *   (unit, question ids in order, title, minutes). Add &mode=mark for the teacher's marking page.
 *
 * Students sit it online (typed answers saved in this browser as they go, photos for handwritten work)
 * or on paper (print it), then "Hand in" downloads one answers file for a Teams assignment.
 * The teacher drops everyone's files on the marking page, which builds one anonymous prompt per
 * candidate for any AI assistant, reads the marks back from the AI's reply, and makes a results code
 * to paste into each student's Teams feedback. Students add that code in the exam bank ("Add marks
 * from my teacher"). Nothing is uploaded anywhere.
 */
(function () {
  "use strict";

  var ANSWERS_APP = "wjec-exambank-answers";
  var RESULTS_PREFIX = "EXAMBANK-RESULTS:";
  var DATA = window.EXAM_DATA || {};
  var UNITS = window.ExamPrompt.UNITS;
  var P = window.ExamPhotos;
  var main = document.getElementById("paper-main");

  // ---------- small helpers
  function h(tag, attrs) {
    var e = document.createElement(tag), a = attrs || {};
    Object.keys(a).forEach(function (k) {
      var v = a[k];
      if (v == null || v === false) return;
      if (k === "class") e.className = v;
      else if (k === "text") e.textContent = v;
      else if (k.slice(0, 2) === "on") e.addEventListener(k.slice(2), v);
      else if (v === true) e.setAttribute(k, "");
      else e.setAttribute(k, v);
    });
    for (var i = 2; i < arguments.length; i++) add(e, arguments[i]);
    return e;
  }
  function add(parent, c) {
    if (c == null || c === false) return;
    if (Array.isArray(c)) { c.forEach(function (x) { add(parent, x); }); return; }
    parent.appendChild(typeof c === "object" ? c : document.createTextNode(String(c)));
  }
  function plural(n, word) { return n + " " + word + (n === 1 ? "" : "s"); }
  function cleanText(v, max) {
    return typeof v === "string" ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").slice(0, max) : "";
  }
  function cleanName(v) { return cleanText(v, 60).replace(/\s+/g, " ").trim(); }
  function store() { try { var s = window.localStorage; s.setItem("__p__", "1"); s.removeItem("__p__"); return s; } catch (e) { return null; } }
  function load(key, fallback) { var s = store(); try { return (s && JSON.parse(s.getItem(key))) || fallback; } catch (e) { return fallback; } }
  function save(key, value) { var s = store(); if (!s) return false; try { s.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; } }
  function copy(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return fallbackCopy(text); });
    }
    return Promise.resolve(fallbackCopy(text));
  }
  function fallbackCopy(text) {
    var ta = h("textarea", { style: "position:fixed;opacity:0" }); ta.value = text;
    document.body.appendChild(ta); ta.select();
    var ok = false; try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
    ta.remove(); return ok;
  }
  function download(blob, name) {
    var a = h("a", { href: URL.createObjectURL(blob), download: name });
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  function slug(s) { return String(s || "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40); }
  function hash(s) { var x = 2166136261; for (var i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619); } return (x >>> 0).toString(36); }
  function clock(sec) {
    sec = Math.max(0, Math.floor(sec));
    var hh = Math.floor(sec / 3600), mm = Math.floor(sec / 60) % 60, ss = sec % 60;
    return (hh ? hh + ":" + (mm < 10 ? "0" : "") : "") + mm + ":" + (ss < 10 ? "0" : "") + ss;
  }
  function date(ts) { return ts ? new Date(ts).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "unknown time"; }
  function utf8b64(s) { return btoa(unescape(encodeURIComponent(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }

  // ---------- the paper, from the link
  function readPaper() {
    var p = new URLSearchParams(location.search);
    var unit = p.get("u");
    if (!UNITS[unit]) return { error: "This link doesn’t contain a paper. Ask your teacher for the paper link again." };
    var all = DATA[UNITS[unit].key] || [];
    var byId = {}; all.forEach(function (q) { byId[q.id] = q; });
    var ids = (p.get("q") || "").split(",").filter(Boolean);
    var questions = ids.map(function (id) { return byId[id]; }).filter(Boolean);
    if (!questions.length) return { error: "This paper has no questions. Ask your teacher for the paper link again." };
    var minutes = Math.max(0, Math.min(600, parseInt(p.get("m"), 10) || 0));
    var title = cleanName(p.get("t") || "") || "Practice paper";
    var paper = { unit: unit, ids: questions.map(function (q) { return q.id; }), questions: questions, title: title, minutes: minutes,
      missing: ids.length - questions.length, mode: p.get("mode") === "mark" ? "mark" : "sit" };
    paper.total = questions.reduce(function (n, q) { return n + q.marks; }, 0);
    paper.id = hash(unit + "|" + paper.ids.join(",") + "|" + title + "|" + minutes);
    return paper;
  }

  /** The link students use, from a paper. */
  function studentLink(paper) {
    var p = new URLSearchParams();
    p.set("u", paper.unit); p.set("q", paper.ids.join(",")); p.set("t", paper.title);
    if (paper.minutes) p.set("m", String(paper.minutes));
    return location.origin + location.pathname + "?" + p.toString();
  }

  function heading(paper, kicker) {
    return [
      kicker ? h("p", { class: "paper-kicker", text: kicker }) : null,
      h("h2", { class: "paper-title", text: paper.title }),
      h("p", { class: "paper-meta", text: UNITS[paper.unit].label + " · " + plural(paper.questions.length, "question") + " · " + paper.total + " marks" +
        (paper.minutes ? " · " + plural(paper.minutes, "minute") : "") }),
      h("p", { class: "print-only paper-print-note", text: "Name: ______________________   Write your answers on lined paper. Start each answer with this paper’s question number (Question 1, Question 2 …) and the part, e.g. (a)." }),
      paper.missing ? h("p", { class: "caution", text: plural(paper.missing, "question") + " in this link no longer exist in the exam bank and have been left out." }) : null
    ];
  }

  function questionBlock(q, n, extra) {
    return h("section", { class: "card pq", id: "pq-" + n },
      h("header", { class: "card-head" },
        h("span", { class: "qid", text: "Question " + n }),
        h("span", { class: "marks", text: plural(q.marks, "mark") }),
        h("span", { class: "pq-source", text: "(" + q.year + " paper, Question " + q.q + ")" })),
      h("img", { class: "q-img", src: q.img, alt: q.text, loading: "lazy" }),
      extra);
  }

  function printWith(cls) {
    document.body.classList.add(cls);
    var done = function () { document.body.classList.remove(cls); window.removeEventListener("afterprint", done); };
    window.addEventListener("afterprint", done);
    // Make sure lazy images are loaded before printing.
    Array.prototype.forEach.call(document.querySelectorAll("img[loading=lazy]"), function (i) { i.loading = "eager"; });
    setTimeout(function () { window.print(); }, 300);
  }

  // =====================================================================================
  // Sitting the paper (students)
  // =====================================================================================
  function sit(paper) {
    var KEY = "wjec-exambank.paper." + paper.id;
    var st = load(KEY, {});
    st.answers = st.answers && typeof st.answers === "object" ? st.answers : {};
    var photos = {};   // question id -> [pictures] (in memory only)
    var savedEl = document.getElementById("saved");
    var saveTimer;
    function persist() {
      var ok = save(KEY, st);
      savedEl.textContent = ok ? "Saved" : "Not saved: your browser is blocking storage";
      clearTimeout(saveTimer); saveTimer = setTimeout(function () { savedEl.textContent = ""; }, 2500);
    }

    add(main, heading(paper, "Practice paper"));

    var nameIn = h("input", { type: "text", id: "cand-name", class: "text-in", maxlength: "60", autocomplete: "name" });
    nameIn.value = st.name || "";
    nameIn.addEventListener("input", function () { st.name = cleanName(nameIn.value); persist(); });

    var intro = h("section", { class: "card paper-intro" },
      h("h3", { text: "Before you start" }),
      h("ul", null,
        h("li", null, "Answer every question. ", paper.minutes ? "The timer shows the time a real exam would give you. It won’t stop you: when the time is up you can keep going, and your teacher will see how long you took." : "There is no time limit."),
        h("li", null, h("strong", { text: "Online: " }), "type your answers in the boxes. Add photos for anything you work out or draw on paper (Boolean algebra, diagrams, trace tables). Your typed answers are saved in this browser as you go."),
        h("li", null, h("strong", { text: "On paper: " }), "print the paper, write your answers, then photograph them. Either add the photos under each question here, or hand the photos straight in to your teacher’s Teams assignment."),
        h("li", null, "When you finish, press ", h("strong", { text: "Hand in" }), " at the bottom. It downloads one file: attach it to your teacher’s assignment in Teams.")),
      h("div", { class: "field" }, h("label", { for: "cand-name", text: "Your name (so your teacher knows whose answers these are)" }), nameIn),
      h("div", { class: "actions" },
        h("button", { class: "btn", type: "button", id: "start-btn", onclick: start }, st.started ? "Carry on" : "Start the paper"),
        h("button", { class: "btn ghost", type: "button", onclick: function () { printWith("printing-paper"); } }, "Print the paper")));
    main.appendChild(intro);

    var list = h("div", { class: "pq-list", id: "pq-list", hidden: true });
    paper.questions.forEach(function (q, i) { list.appendChild(questionBlock(q, i + 1, answerArea(q, i + 1))); });
    main.appendChild(list);

    var handMsg = h("p", { class: "hand-msg", role: "status" });
    var hand = h("section", { class: "card hand-in", id: "hand-in", hidden: true },
      h("h3", { text: "Hand in" }),
      h("p", { id: "hand-summary" }),
      h("p", { class: "note", text: "This downloads one file with your answers and photos. Attach it to your teacher’s assignment in Microsoft Teams and press Hand in there. If you wrote on paper and didn’t add photos here, hand your photos in to Teams instead." }),
      h("div", { class: "actions" }, h("button", { class: "btn", type: "button", id: "hand-btn", onclick: handIn }, "Hand in: download my answers file")),
      handMsg);
    main.appendChild(hand);

    function answerArea(q, n) {
      var ta = h("textarea", { rows: "6", id: "ans-" + n, placeholder: "Type your answer, labelling each part, e.g. (a) ... (b) ..." });
      ta.value = st.answers[q.id] || "";
      ta.addEventListener("input", function () { st.answers[q.id] = ta.value; persist(); summary(); });
      var input = h("input", { type: "file", accept: "image/*", multiple: true, class: "visually-hidden", id: "ph-" + n });
      var listEl = h("ol", { class: "photo-list" });
      var err = h("p", { class: "photo-error", role: "alert" });
      photos[q.id] = [];
      function draw() {
        listEl.textContent = "";
        photos[q.id].forEach(function (p, i) {
          var t = P.thumbnail(p, 96); t.setAttribute("aria-hidden", "true");
          listEl.appendChild(h("li", { class: "photo-item" }, t, h("span", { class: "photo-name", text: "Photo " + (i + 1) }),
            h("span", { class: "photo-tools" },
              h("button", { type: "button", class: "photo-btn", "aria-label": "Rotate photo " + (i + 1) + " for question " + n, title: "Rotate", onclick: function () { p.rot = (p.rot + 90) % 360; draw(); } }, "⟳"),
              h("button", { type: "button", class: "photo-btn", "aria-label": "Remove photo " + (i + 1) + " for question " + n, title: "Remove", onclick: function () { photos[q.id].splice(i, 1); draw(); summary(); } }, "✕"))));
        });
      }
      input.addEventListener("change", function () {
        var files = Array.prototype.slice.call(input.files); input.value = ""; err.textContent = "";
        var room = P.MAX_PHOTOS - photos[q.id].length;
        if (files.length > room) { err.textContent = "Up to " + P.MAX_PHOTOS + " photos per question."; files = files.slice(0, Math.max(0, room)); }
        Promise.all(files.map(function (f) { return P.loadFile(f).then(function (pic) { pic.rot = 0; return pic; }, function (e) { err.textContent = e.message; return null; }); }))
          .then(function (pics) { pics.forEach(function (p) { if (p) photos[q.id].push(p); }); draw(); summary(); });
      });
      return h("div", { class: "pq-answer" },
        h("label", { for: "ans-" + n, class: "visually-hidden", text: "Your answer to question " + n }), ta,
        h("div", { class: "photo-head" },
          h("label", { class: "btn ghost small photo-add" }, "Add photos for question " + n, input),
          h("span", { class: "note", text: "Photos are kept until you close this page, so add them just before you hand in." })),
        listEl, err);
    }

    function summary() {
      var typed = 0, pics = 0, answered = 0;
      paper.questions.forEach(function (q) {
        var t = (st.answers[q.id] || "").trim(), n = (photos[q.id] || []).length;
        if (t) typed++; pics += n; if (t || n) answered++;
      });
      document.getElementById("hand-summary").textContent = "You have answered " + answered + " of " + paper.questions.length +
        " questions (" + plural(typed, "typed answer") + ", " + plural(pics, "photo") + ")." +
        (answered < paper.questions.length ? " Unanswered questions get 0 marks." : "");
    }

    // ---- timer (never stops the student)
    var bar = document.getElementById("timer-bar"), timerEl = document.getElementById("timer");
    var warned = false;
    function tick() {
      var used = (Date.now() - st.started) / 1000;
      if (!paper.minutes) { timerEl.textContent = "Time taken " + clock(used); return; }
      var left = paper.minutes * 60 - used;
      if (left > 0) {
        timerEl.textContent = "Time left " + clock(left);
        timerEl.className = "timer" + (left < 300 ? " low" : "");
      } else {
        timerEl.textContent = "Time’s up · " + clock(-left) + " over. Keep going if you need to.";
        timerEl.className = "timer over";
        if (!warned) { warned = true; timerEl.setAttribute("aria-live", "assertive"); setTimeout(function () { timerEl.setAttribute("aria-live", "off"); }, 3000); }
      }
    }
    function start() {
      if (!st.started) { st.started = Date.now(); persist(); }
      intro.hidden = true; list.hidden = false; hand.hidden = false; bar.hidden = false;
      tick(); setInterval(tick, 1000); summary();
      var first = document.getElementById("pq-1"); if (first) first.scrollIntoView({ block: "start" });
    }
    if (st.started) {
      document.getElementById("start-btn").textContent = "Carry on (your answers are saved)";
    }

    function handIn() {
      if (!st.name) {
        handMsg.textContent = "Type your name first (at the top), so your teacher knows whose answers these are.";
        intro.hidden = false; nameIn.focus(); return;
      }
      handMsg.textContent = "Making your answers file…";
      var answers = {};
      paper.questions.forEach(function (q) {
        var text = (st.answers[q.id] || "").trim(), pics = (photos[q.id] || []).map(P.toDataUrl);
        if (text || pics.length) answers[q.id] = { text: text, photos: pics };
      });
      var now = Date.now();
      var file = {
        app: ANSWERS_APP, version: 1,
        paper: { unit: paper.unit, ids: paper.ids, title: paper.title, minutes: paper.minutes },
        name: st.name, started: st.started || now, handedIn: now,
        minutesTaken: st.started ? Math.round((now - st.started) / 60000) : null,
        answers: answers
      };
      var name = "answers-" + slug(paper.title) + "-" + slug(st.name) + ".json";
      download(new Blob([JSON.stringify(file)], { type: "application/json" }), name);
      st.handedIn = now; persist();
      handMsg.textContent = "Downloaded " + name + ". Attach it to the assignment in Teams and press Hand in there. You can change your answers and download it again if you need to.";
    }
  }

  // =====================================================================================
  // Marking (teacher)
  // =====================================================================================
  function mark(paper) {
    var KEY = "wjec-exambank.marking." + paper.id;
    var saved = load(KEY, { marks: {} });
    var candidates = [];   // { key, name, started, handedIn, minutesTaken, answers: {id: {text, photos:[dataURL]}}, pages: [dataURL] }
    var problems = [];

    add(main, heading(paper, "Marking"));
    var link = studentLink(paper);
    var linkMsg = h("span", { class: "copied", "aria-live": "polite" });
    main.appendChild(h("section", { class: "card" },
      h("p", { class: "note", text: "Student link (put this in your Teams assignment):" }),
      h("p", { class: "paper-link" }, h("a", { href: link, target: "_blank", rel: "noopener", text: link })),
      h("div", { class: "actions" },
        h("button", { class: "btn ghost small", type: "button", onclick: function () { copy(link).then(function (ok) { linkMsg.textContent = ok ? "Link copied." : "Copy failed."; }); } }, "Copy student link"),
        h("button", { class: "btn ghost small", type: "button", onclick: function () { printWith("printing-paper"); } }, "Print the paper"),
        h("button", { class: "btn ghost small", type: "button", onclick: function () { printWith("printing-ms"); } }, "Print the mark scheme"),
        linkMsg)));

    main.appendChild(h("section", { class: "caution" },
      h("strong", { text: "Private and anonymous. " }),
      "Students’ files are read in this browser only; nothing is uploaded. Prompts call each student “Candidate 1”, “Candidate 2” and so on, never by name, and photos are renamed the same way. Use an AI assistant your school approves for student work. Marks you record here are kept on this computer."));

    // Hidden lists used only when printing.
    var printQ = h("div", { class: "print-only print-paper-list" });
    paper.questions.forEach(function (q, i) { printQ.appendChild(questionBlock(q, i + 1)); });
    var printMs = h("div", { class: "print-only print-ms-list" }, h("h2", { text: "Mark scheme: " + paper.title }));
    paper.questions.forEach(function (q, i) {
      printMs.appendChild(h("section", { class: "pq" }, h("h3", { text: "Question " + (i + 1) + " (" + q.year + " paper, Question " + q.q + ", " + plural(q.marks, "mark") + ")" }),
        h("img", { class: "ms-img", src: q.msImg, alt: q.msText || "Mark scheme", loading: "lazy" })));
    });
    main.appendChild(printQ); main.appendChild(printMs);

    // Loading files.
    var status = h("div", { class: "class-status", role: "status", "aria-live": "polite" });
    var input = h("input", { type: "file", multiple: true, accept: ".json,.zip,application/json,application/zip", class: "visually-hidden", id: "mark-files" });
    input.addEventListener("change", function () { readFiles(input.files); input.value = ""; });
    var drop = h("section", { class: "card drop" },
      h("p", null, h("strong", { text: "Drop students’ answers files here" }), " (.json files, or the Student Work zip downloaded from your class team’s SharePoint)"),
      h("label", { for: "mark-files", class: "btn" }, "Choose files"), input, status);
    ["dragenter", "dragover"].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add("is-over"); }); });
    ["dragleave", "drop"].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove("is-over"); }); });
    drop.addEventListener("drop", function (e) { if (e.dataTransfer && e.dataTransfer.files.length) readFiles(e.dataTransfer.files); });
    main.appendChild(drop);

    // Students who handed in photos only.
    var pName = h("input", { type: "text", class: "text-in", id: "photo-name", maxlength: "60" });
    var pFiles = h("input", { type: "file", accept: "image/*", multiple: true, class: "visually-hidden", id: "photo-files" });
    var pMsg = h("p", { class: "photo-error", role: "alert" });
    pFiles.addEventListener("change", function () {
      var name = cleanName(pName.value), files = Array.prototype.slice.call(pFiles.files); pFiles.value = "";
      if (!name) { pMsg.textContent = "Type the student’s name first."; pName.focus(); return; }
      pMsg.textContent = "Reading photos…";
      Promise.all(files.slice(0, 16).map(function (f) { return P.loadFile(f).then(function (pic) { pic.rot = 0; return P.toDataUrl(pic); }, function (e) { pMsg.textContent = e.message; return null; }); }))
        .then(function (urls) {
          urls = urls.filter(Boolean);
          if (!urls.length) return;
          addCandidate({ name: name, answers: {}, pages: urls, handedIn: Date.now(), started: null, minutesTaken: null });
          pMsg.textContent = ""; pName.value = "";
          render();
        });
    });
    main.appendChild(h("details", { class: "card" },
      h("summary", { text: "A student handed in photos instead of a file" }),
      h("p", { class: "note", text: "Add their photographed pages in order. The prompt asks the AI to match their answers to the questions using the question numbers they wrote." }),
      h("div", { class: "field" }, h("label", { for: "photo-name", text: "Student’s name" }), pName),
      h("label", { for: "photo-files", class: "btn ghost small" }, "Choose their photos"), pFiles, pMsg));

    var listEl = h("div", { class: "cand-list" });
    var resultsEl = h("section", { class: "card results", hidden: true });
    main.appendChild(listEl); main.appendChild(resultsEl);

    function readFiles(files) {
      status.textContent = "Reading files…";
      var jobs = Array.prototype.map.call(files, function (f) {
        if (/\.zip$/i.test(f.name)) {
          return f.arrayBuffer().then(window.ExamZip.readJsonFiles).catch(function (e) { problems.push(f.name + ": " + e.message); return []; });
        }
        if (!/\.json$/i.test(f.name)) { problems.push(f.name + " was skipped (choose .json or .zip files)."); return Promise.resolve([]); }
        return f.text().then(function (text) { return [{ name: f.name, text: text }]; });
      });
      Promise.all(jobs).then(function (lists) {
        lists.forEach(function (items) { items.forEach(function (it) { if (it.error) problems.push(it.name + ": " + it.error); else parseFile(it.text, it.name); }); });
        render();
      });
    }

    function parseFile(text, file) {
      var raw;
      try { raw = JSON.parse(text); } catch (e) { problems.push(file + " is not an answers file."); return; }
      if (!raw || raw.app !== ANSWERS_APP || !raw.paper) { problems.push(file + " is not an answers file from a practice paper."); return; }
      if (String(raw.paper.unit) !== paper.unit || !Array.isArray(raw.paper.ids) || raw.paper.ids.join(",") !== paper.ids.join(",")) {
        problems.push(file + " is for a different paper (" + cleanName(raw.paper.title || "untitled") + ")."); return;
      }
      var name = cleanName(raw.name);
      if (!name) { problems.push(file + " has no student name."); return; }
      var answers = {};
      paper.questions.forEach(function (q) {
        var a = raw.answers && raw.answers[q.id];
        if (!a || typeof a !== "object") return;
        var photos = Array.isArray(a.photos) ? a.photos.filter(function (u) { return typeof u === "string" && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(u) && u.length < 8e6; }).slice(0, 8) : [];
        var t = cleanText(a.text, 20000).trim();
        if (t || photos.length) answers[q.id] = { text: t, photos: photos };
      });
      var num = function (v) { return typeof v === "number" && isFinite(v) && v >= 0 ? v : null; };
      addCandidate({ name: name, answers: answers, pages: [], started: num(raw.started), handedIn: num(raw.handedIn), minutesTaken: num(raw.minutesTaken) });
    }

    function addCandidate(c) {
      c.key = c.name.toLowerCase();
      var old = candidates.filter(function (x) { return x.key === c.key; })[0];
      if (old) {
        if ((c.handedIn || 0) < (old.handedIn || 0)) { problems.push("An older file from " + c.name + " was ignored."); return; }
        candidates.splice(candidates.indexOf(old), 1);
      }
      candidates.push(c);
      candidates.sort(function (a, b) { return a.name.localeCompare(b.name); });
    }

    function marksFor(c) {
      var m = saved.marks[c.key];
      return Array.isArray(m) && m.length === paper.questions.length ? m : paper.questions.map(function () { return null; });
    }
    function setMarks(c, m) { saved.marks[c.key] = m; save(KEY, saved); }
    function total(m) { return m.reduce(function (n, x) { return n + (x || 0); }, 0); }
    function complete(m) { return m.every(function (x) { return x !== null; }); }

    function render() {
      status.textContent = candidates.length ? plural(candidates.length, "student") + " loaded." : "";
      if (problems.length) {
        status.appendChild(h("details", { class: "problems" }, h("summary", { text: plural(problems.length, "file") + " could not be used" }),
          h("ul", null, problems.map(function (p) { return h("li", { text: p }); }))));
      }
      listEl.textContent = "";
      candidates.forEach(function (c, i) { listEl.appendChild(candidateCard(c, i + 1)); });
      renderResults();
    }

    function candidateCard(c, n) {
      var m = marksFor(c);
      var nPhotos = 0, nAnswered = 0;
      paper.questions.forEach(function (q) { var a = c.answers[q.id]; if (a) { nAnswered++; nPhotos += a.photos.length; } });
      var msg = h("span", { class: "copied", "aria-live": "polite" });
      var promptText = window.ExamPrompt.paper(paper, mapAnswers(c), c.pages.length);
      var hasImages = !!(nPhotos || c.pages.length);

      var inputs = paper.questions.map(function (q, i) {
        var inp = h("input", { type: "number", min: "0", max: String(q.marks), step: "1", id: "m-" + n + "-" + i, "aria-label": "Candidate " + n + " question " + (i + 1) + " mark out of " + q.marks });
        if (m[i] !== null) inp.value = m[i];
        inp.addEventListener("input", function () {
          var v = inp.value === "" ? null : Math.max(0, Math.min(q.marks, Math.round(Number(inp.value))));
          m[i] = isFinite(v) ? v : null; setMarks(c, m); showDone(); renderResults();
        });
        return inp;
      });
      var totalEl = h("p", { class: "cand-total" });
      function summaryText() { return complete(m) ? "Total: " + total(m) + " / " + paper.total + " (" + Math.round(100 * total(m) / paper.total) + "%)" : "Marked " + m.filter(function (x) { return x !== null; }).length + " of " + paper.questions.length + " questions"; }
      var chip = h("span", { class: "chip" });
      function showDone() {
        totalEl.textContent = summaryText();
        chip.textContent = complete(m) ? "Marked" : "Not marked yet";
        chip.classList.toggle("done", complete(m));
      }
      showDone();

      var reply = h("textarea", { rows: "4", id: "reply-" + n, placeholder: "Paste the AI’s whole reply here. The marks are read from the MARKS list at the end." });
      reply.addEventListener("input", function () {
        var got = window.ExamPrompt.parseMarks(reply.value, paper.questions);
        var found = got.filter(function (x) { return x !== null; }).length;
        if (!found) { msg.textContent = "No MARKS list found yet."; return; }
        got.forEach(function (v, i) { if (v !== null) { m[i] = v; inputs[i].value = v; } });
        setMarks(c, m); showDone(); renderResults();
        msg.textContent = "Read " + found + " of " + paper.questions.length + " marks. Check them below.";
      });

      var timeLine = c.minutesTaken != null ? " · took " + c.minutesTaken + " min" + (paper.minutes && c.minutesTaken > paper.minutes ? " (" + (c.minutesTaken - paper.minutes) + " over)" : "") : "";
      return h("section", { class: "card cand", id: "cand-" + n },
        h("header", { class: "cand-head" },
          h("h3", null, "Candidate " + n, h("span", { class: "cand-name", text: " · " + c.name })),
          chip),
        h("p", { class: "note", text: c.pages.length ? "Handed in " + plural(c.pages.length, "photographed page") + "." :
          "Answered " + nAnswered + " of " + paper.questions.length + " questions · " + plural(nPhotos, "photo") + " · handed in " + date(c.handedIn) + timeLine }),
        h("ol", { class: "steps" },
          h("li", null, "Download the prompt file", hasImages ? " and the images" : "", ". In your AI assistant, attach the prompt file", hasImages ? " and the images" : "",
            ", then paste the short instruction that the button copies for you and send it.",
            h("div", { class: "actions" },
              h("button", { class: "btn small", type: "button", onclick: function () {
                var file = "candidate-" + n + "-prompt.txt";
                copy(fileInstruction(file, hasImages)).then(function (ok) {
                  msg.textContent = file + " downloaded" + (ok ? " and the instruction copied: attach the file" + (hasImages ? " and images" : "") + ", then paste." : ". Attach it and type: Mark this using the instructions in the attached file " + file + ".");
                });
                download(new Blob([promptText], { type: "text/plain;charset=utf-8" }), file);
              } }, "Download prompt"),
              hasImages ? h("button", { class: "btn ghost small", type: "button", onclick: function () { images(c, n, msg); } }, "Download images") : null,
              h("button", { class: "linkish", type: "button", title: "For short papers: some AI chat boxes cut off long prompts", onclick: function () {
                copy(promptText).then(function (ok) { msg.textContent = ok ? "Prompt copied for Candidate " + n + " (" + promptText.length.toLocaleString() + " characters). If your AI assistant cuts it off, use Download prompt instead." : "Copy failed."; });
              } }, "or copy the prompt instead"),
              msg)),
          h("li", null, h("label", { for: "reply-" + n, text: "Paste the AI’s reply (or type the marks yourself below)." }), reply),
          h("li", null, "Check the marks.",
            h("div", { class: "mark-grid" }, paper.questions.map(function (q, i) {
              return h("label", { class: "mark-cell", for: "m-" + n + "-" + i }, h("span", { text: "Q" + (i + 1) }), inputs[i], h("span", { class: "out-of", text: "/" + q.marks }));
            })), totalEl),
          h("li", null, "Return the marks: copy the results and paste them into this student’s feedback in the Teams assignment, along with any of the AI’s feedback you want to pass on.",
            h("div", { class: "actions" }, h("button", { class: "btn ghost small", type: "button", onclick: function () {
              if (!complete(m)) { msg.textContent = "Fill in every question’s mark first."; return; }
              copy(resultsText(c, m)).then(function (ok) { msg.textContent = ok ? "Results copied: paste them into " + c.name + "’s feedback in Teams." : "Copy failed."; });
            } }, "Copy results for Teams")))));
    }

    function fileInstruction(file, hasImages) {
      return "Mark this practice paper. Follow every instruction in the attached text file " + file + ": it has the questions, the official mark schemes and the candidate's typed answers." +
        (hasImages ? " The attached images are the candidate's handwritten answers, labelled by question or page." : "") +
        " Finish with the MARKS block exactly as the file asks.";
    }

    function mapAnswers(c) {
      var out = {};
      paper.questions.forEach(function (q) { var a = c.answers[q.id]; if (a) out[q.id] = { text: a.text, photos: a.photos.length }; });
      return out;
    }

    function images(c, n, msg) {
      msg.textContent = "Making images…";
      var jobs = [];
      if (c.pages.length) c.pages.forEach(function (u, i) { jobs.push({ url: u, label: "Page " + (i + 1) + " of " + c.pages.length }); });
      else paper.questions.forEach(function (q, qi) {
        var a = c.answers[q.id];
        if (a) a.photos.forEach(function (u, i) { jobs.push({ url: u, label: "Question " + (qi + 1) + ", photo " + (i + 1) + " of " + a.photos.length }); });
      });
      Promise.all(jobs.map(function (j) { return P.loadUrl(j.url).then(function (pic) { pic.rot = 0; return { picture: pic, label: j.label }; }); }))
        .then(P.combine)
        .then(function (out) {
          out.forEach(function (im, i) {
            setTimeout(function () { download(im.blob, "candidate-" + n + "-image-" + (i + 1) + "-of-" + out.length + ".jpg"); }, i * 400);
          });
          msg.textContent = plural(out.length, "image") + " downloaded for Candidate " + n + ". Attach " + (out.length > 1 ? "them in order" : "it") + " with the prompt.";
        }, function (e) { msg.textContent = "Couldn’t make the images: " + e.message; });
    }

    function resultsCode(m) {
      return RESULTS_PREFIX + utf8b64(JSON.stringify({ v: 1, u: paper.unit, t: paper.title, q: paper.ids, s: m }));
    }
    function resultsText(c, m) {
      var parts = paper.questions.map(function (q, i) { return "Q" + (i + 1) + " " + m[i] + "/" + q.marks; });
      return "Practice paper: " + paper.title + "\n" +
        "Your marks: " + parts.join(", ") + ". Total " + total(m) + "/" + paper.total + " (" + Math.round(100 * total(m) / paper.total) + "%).\n\n" +
        "To add these marks to your exam bank record, open the exam bank, choose “Add marks from my teacher” and paste this code:\n" + resultsCode(m);
    }

    function renderResults() {
      var done = candidates.filter(function (c) { return complete(marksFor(c)); });
      resultsEl.hidden = !candidates.length;
      resultsEl.textContent = "";
      if (!candidates.length) return;
      resultsEl.appendChild(h("h3", { text: "Class results" }));
      var table = h("table", { class: "an-table results-table" },
        h("thead", null, h("tr", null, h("th", { scope: "col", text: "Student" }),
          paper.questions.map(function (q, i) { return h("th", { scope: "col", class: "an-num", text: "Q" + (i + 1) + " /" + q.marks }); }),
          h("th", { scope: "col", class: "an-num", text: "Total /" + paper.total }), h("th", { scope: "col", class: "an-num", text: "%" }))));
      var tb = h("tbody");
      candidates.forEach(function (c) {
        var m = marksFor(c);
        tb.appendChild(h("tr", null, h("th", { scope: "row", class: "an-topic", text: c.name }),
          m.map(function (x) { return h("td", { class: "an-num", text: x === null ? "–" : String(x) }); }),
          h("td", { class: "an-num", text: complete(m) ? String(total(m)) : "–" }),
          h("td", { class: "an-num", text: complete(m) ? Math.round(100 * total(m) / paper.total) + "%" : "–" })));
      });
      // Average per question over marked students.
      if (done.length) {
        tb.appendChild(h("tr", { class: "avg-row" }, h("th", { scope: "row", class: "an-topic", text: "Average (" + done.length + " marked)" }),
          paper.questions.map(function (q, i) {
            var avg = done.reduce(function (n, c) { return n + marksFor(c)[i]; }, 0) / done.length;
            return h("td", { class: "an-num", text: (Math.round(avg * 10) / 10) + " (" + Math.round(100 * avg / q.marks) + "%)" });
          }),
          h("td", { class: "an-num", text: String(Math.round(done.reduce(function (n, c) { return n + total(marksFor(c)); }, 0) / done.length * 10) / 10) }),
          h("td", { class: "an-num", text: Math.round(100 * done.reduce(function (n, c) { return n + total(marksFor(c)); }, 0) / done.length / paper.total) + "%" })));
      }
      table.appendChild(tb);
      resultsEl.appendChild(h("div", { class: "an-scroll" }, table));
      resultsEl.appendChild(h("div", { class: "actions" }, h("button", { class: "btn ghost small", type: "button", onclick: function () {
        var cell = function (v) { var s = v == null ? "" : String(v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
        var rows = [["Student"].concat(paper.questions.map(function (q, i) { return "Q" + (i + 1) + " (" + q.year + " Q" + q.q + ") /" + q.marks; }), ["Total /" + paper.total, "%"])];
        candidates.forEach(function (c) {
          var m = marksFor(c);
          rows.push([c.name].concat(m.map(function (x) { return x === null ? "" : x; }), [complete(m) ? total(m) : "", complete(m) ? Math.round(100 * total(m) / paper.total) : ""]));
        });
        download(new Blob([rows.map(function (r) { return r.map(cell).join(","); }).join("\r\n") + "\r\n"], { type: "text/csv" }), "results-" + slug(paper.title) + ".csv");
      } }, "Download as CSV (for Excel)")));
    }

    render();
  }

  // ---------- start
  var paper = readPaper();
  if (paper.error) {
    var e = document.getElementById("paper-error");
    e.textContent = paper.error; e.hidden = false;
    return;
  }
  document.title = paper.title + " · " + UNITS[paper.unit].label + " · WJEC Computer Science Exam Bank";
  if (paper.mode === "mark") mark(paper); else sit(paper);

  window.ExamPaper = { studentLink: studentLink, RESULTS_PREFIX: RESULTS_PREFIX };
})();
