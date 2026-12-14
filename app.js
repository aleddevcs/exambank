(function () {
  "use strict";

  /*
   * Deep links (for the revision site and anywhere else):
   *   index.html?unit=1                      a unit
   *   index.html?unit=1&topic=9              a specification topic in that unit
   *   index.html?unit=3&year=2019            one paper
   *   index.html?unit=1&q=binary+search      a search
   *   index.html?unit=4&id=2019-Q5           jump to one question
   * The address bar keeps up with the filters, so any view can be copied and shared.
   */
  var UNITS = {
    "1": { key: "unit1", label: "AS Unit 1", title: "AS Unit 1: Fundamentals of Computer Science",
           name: "WJEC AS Computer Science Unit 1 (Fundamentals of Computer Science)" },
    "3": { key: "unit3", label: "A2 Unit 3", title: "A2 Unit 3: Programming and System Development",
           name: "WJEC A level Computer Science Unit 3 (Programming and System Development)" },
    "4": { key: "unit4", label: "A2 Unit 4", title: "A2 Unit 4: Computer Architecture, Data, Communication and Applications",
           name: "WJEC A level Computer Science Unit 4 (Computer Architecture, Data, Communication and Applications)" }
  };
  var DATA = window.EXAM_DATA || {};

  var el = function (id) { return document.getElementById(id); };
  var fTopic = el("f-topic"), fYear = el("f-year"), fSearch = el("f-search");
  var list = el("list"), count = el("count"), tpl = el("card-tpl");
  var unit = "1", questions = [];
  var missingTopic = null;   // a linked topic number that has no past paper questions in this unit
  var topicNum = function (t) { return parseInt(t, 10) || 0; };   // topics are "N. Name" from the spec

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
    var s = fSearch.value.trim().toLowerCase();
    if (s && (q.text + " " + q.topics.join(" ")).toLowerCase().indexOf(s) < 0) return false;
    return true;
  }

  // ---- address bar
  function writeUrl(id) {
    var p = new URLSearchParams();
    p.set("unit", unit);
    if (fTopic.value) p.set("topic", topicNum(fTopic.value));
    if (fYear.value) p.set("year", fYear.value);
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
    render();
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

    var marker = node.querySelector(".marker");
    node.querySelector(".mark-btn").onclick = function () {
      marker.hidden = !marker.hidden;
      if (!marker.hidden) marker.querySelector("textarea").focus();
    };
    var copied = node.querySelector(".copied");
    node.querySelector(".copy-btn").onclick = function () {
      var answer = marker.querySelector("textarea").value.trim();
      copy(markingPrompt(q, answer)).then(function (ok) {
        copied.textContent = ok
          ? "Copied. Paste it into your AI assistant" + (answer ? "." : " and attach the photo of your answer.")
          : "Copy failed. Your browser blocked it.";
        setTimeout(function () { copied.textContent = ""; }, 6000);
      });
    };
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

  function update() { missingTopic = null; render(); writeUrl(); }

  // ---- AI marking prompt
  function markingPrompt(q, answer) {
    return [
      "You are an experienced WJEC examiner for " + UNITS[unit].name + ".",
      "Mark the student's answer below strictly against the official WJEC mark scheme. Only award marks for points in the mark scheme (or clearly equivalent to them), and do not go over the maximum for any part.",
      "",
      "=== QUESTION (" + q.year + " paper, Question " + q.q + ", " + q.marks + " marks) ===",
      q.text,
      "",
      "=== OFFICIAL MARK SCHEME ===",
      "(Copied from a PDF table, so columns may run together: the marks and assessment-objective codes such as 1.1b appear beside each point.)",
      "(Notation: in the question and mark scheme, NOT A or NOT(A + B) stands for a bar drawn over A or over (A + B), so a student's bar, NOT, ¬ or ' all mean the same. Text in [square brackets] describes a diagram or table drawn in the paper.)",
      q.msText || "(not available)",
      "",
      "=== STUDENT'S ANSWER ===",
      answer || "The student's answer is in the attached image. Read it carefully before marking.",
      "",
      "=== PLEASE RESPOND WITH ===",
      "1. The mark for each part and the total, out of " + q.marks + ".",
      "2. For each mark awarded, the mark scheme point it matches.",
      "3. The mark scheme points the student missed.",
      "4. Two or three specific things the student could do to improve this answer.",
      "If the question is marked using bands (extended response), state the band and explain why."
    ].join("\n");
  }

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
  [fTopic, fYear].forEach(function (s) { s.onchange = update; });
  var timer;
  fSearch.oninput = function () { clearTimeout(timer); timer = setTimeout(update, 150); };
  readUrl();
})();
