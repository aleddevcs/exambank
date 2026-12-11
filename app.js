(function () {
  "use strict";

  var UNITS = {
    unit1: { name: "WJEC AS Computer Science Unit 1 (Fundamentals of Computer Science)" }
  };
  var unit = "unit1";
  var questions = (window.EXAM_DATA && window.EXAM_DATA[unit]) || [];

  var el = function (id) { return document.getElementById(id); };
  var fTopic = el("f-topic"), fYear = el("f-year"), fSearch = el("f-search");
  var list = el("list"), count = el("count"), tpl = el("card-tpl");

  // ---- filters
  var topics = {}, years = {};
  questions.forEach(function (q) {
    years[q.year] = true;
    q.topics.forEach(function (t) { topics[t] = (topics[t] || 0) + 1; });
  });
  var num = function (t) { return parseInt(t, 10) || 0; };   // topics are "N. Name" from the spec
  Object.keys(topics).sort(function (a, b) { return num(a) - num(b); }).forEach(function (t) {
    fTopic.add(new Option(t + " (" + topics[t] + ")", t));
  });
  Object.keys(years).sort().forEach(function (y) { fYear.add(new Option(y, y)); });

  function matches(q) {
    if (fTopic.value && q.topics.indexOf(fTopic.value) < 0) return false;
    if (fYear.value && String(q.year) !== fYear.value) return false;
    var s = fSearch.value.trim().toLowerCase();
    if (s && (q.text + " " + q.topics.join(" ")).toLowerCase().indexOf(s) < 0) return false;
    return true;
  }

  // ---- cards
  function card(q) {
    var node = tpl.content.firstElementChild.cloneNode(true);
    node.id = q.id;
    node.querySelector(".qid").textContent = q.year + " Question " + q.q;
    node.querySelector(".marks").textContent = q.marks + (q.marks === 1 ? " mark" : " marks");
    var tags = node.querySelector(".tags");
    q.topics.forEach(function (t) {
      var b = document.createElement("button");
      b.type = "button"; b.className = "tag"; b.textContent = t;
      b.title = "Show all " + t + " questions";
      b.onclick = function () { fTopic.value = t; render(); window.scrollTo(0, 0); };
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
    var shown = questions.filter(matches);
    list.textContent = "";
    var frag = document.createDocumentFragment();
    shown.forEach(function (q) { frag.appendChild(card(q)); });
    list.appendChild(frag);
    var marks = shown.reduce(function (a, q) { return a + q.marks; }, 0);
    count.textContent = shown.length + " question" + (shown.length === 1 ? "" : "s") + ", " + marks + " marks";
  }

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

  // ---- random question
  el("random-btn").onclick = function () {
    var pool = questions.filter(matches);
    if (!pool.length) return;
    var q = pool[Math.floor(Math.random() * pool.length)];
    var node = document.getElementById(q.id);
    node.scrollIntoView({ behavior: "smooth", block: "start" });
    node.classList.add("flash");
    setTimeout(function () { node.classList.remove("flash"); }, 1500);
  };

  [fTopic, fYear].forEach(function (s) { s.onchange = render; });
  var timer;
  fSearch.oninput = function () { clearTimeout(timer); timer = setTimeout(render, 150); };
  render();
})();
