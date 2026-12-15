/*
 * Marking prompts for AI assistants, shared by the exam bank (one question) and papers (a whole paper).
 * Keep the wording in step with the mark schemes: see README ("Boolean simplification prompts").
 */
(function () {
  "use strict";

  var UNITS = {
    "1": { key: "unit1", label: "AS Unit 1", title: "AS Unit 1: Fundamentals of Computer Science",
           name: "WJEC AS Computer Science Unit 1 (Fundamentals of Computer Science)" },
    "3": { key: "unit3", label: "A2 Unit 3", title: "A2 Unit 3: Programming and System Development",
           name: "WJEC A level Computer Science Unit 3 (Programming and System Development)" },
    "4": { key: "unit4", label: "A2 Unit 4", title: "A2 Unit 4: Computer Architecture, Data, Communication and Applications",
           name: "WJEC A level Computer Science Unit 4 (Computer Architecture, Data, Communication and Applications)" }
  };

  var PDF_NOTE = "(Copied from a PDF table, so columns may run together: the marks and assessment-objective codes such as 1.1b appear beside each point.)";
  var NOTATION = "(Notation: in the question and mark scheme, NOT A or NOT(A + B) stands for a bar drawn over A or over (A + B), so a student's bar, NOT, ¬ or ' all mean the same. Text in [square brackets] describes a diagram or table drawn in the paper.)";

  /** The prompt for one question (the exam bank's "Mark my answer"). */
  function single(q, unit, answer, photo) {
    return [
      "You are an experienced WJEC examiner for " + UNITS[unit].name + ".",
      "Mark the student's answer below strictly against the official WJEC mark scheme. Only award marks for points in the mark scheme (or clearly equivalent to them), and do not go over the maximum for any part.",
      "",
      "=== QUESTION (" + q.year + " paper, Question " + q.q + ", " + q.marks + " marks) ===",
      q.text,
      "",
      "=== OFFICIAL MARK SCHEME ===",
      PDF_NOTE,
      NOTATION,
      q.msText || "(not available)",
      "",
      booleanGuidance(q),
      "=== STUDENT'S ANSWER ===",
      answerSection(answer, photo),
      "",
      "=== PLEASE RESPOND WITH ===",
      "1. The mark for each part and the total, out of " + q.marks + ".",
      "2. For each mark awarded, the mark scheme point it matches.",
      "3. The mark scheme points the student missed.",
      "4. Two or three specific things the student could do to improve this answer.",
      "If the question is marked using bands (extended response), state the band and explain why.",
      "End with one line on its own in exactly this form, so the student can record it: Total: X/" + q.marks
    ].filter(function (line) { return line !== null; }).join("\n");
  }

  /** Questions that ask the student to simplify a Boolean expression (Logical operations, Units 1 and 3). */
  function isBooleanSimplification(q) {
    return /simplif/i.test(q.text) && q.topics.some(function (t) { return /^2\.\s*Logical operations/.test(t); });
  }

  /*
   * WJEC award full marks for a correct simplification reached by valid steps, however many steps are
   * shown ("may use more or fewer rules and correctly arrive at the answer – award full marks"; "may award
   * many marks for each line"). Marks per step are for answers that end up wrong. AI markers tend to count
   * the mark scheme's lines instead, so spell this out.
   */
  function booleanGuidance(q) {
    if (!isBooleanSimplification(q)) return null;
    return [
      "=== HOW WJEC MARK BOOLEAN SIMPLIFICATION (follow this) ===",
      "- The lines in the mark scheme are one possible route, not a required number of steps.",
      "- If the student's final expression is correct (or equivalent, e.g. terms in a different order) and every step they wrote is a valid use of a Boolean law, identity or rule, award FULL marks. This applies even if they used fewer lines than the mark scheme, combined several simplifications in one line, worked in a different order or used a different valid method. One line can earn several marks.",
      "- Only mark step by step when the final answer is wrong or unfinished: then award one mark for each correct, valid simplification, up to the maximum the mark scheme allows for a wrong answer.",
      "- The question asks the student to show their working, so some working must be shown. A final answer with no working should not get full marks, and a truth table alone gets no credit for the simplification.",
      "- If the question requires a particular law (for example De Morgan's) or asks the student to name each law used, check that they did. That part is required.",
      ""
    ].join("\n");
  }

  function answerSection(answer, photo) {
    if (!photo || !photo.photos) return answer || "The student's answer is in the attached image. Read it carefully before marking.";
    var text = "The student's handwritten answer is in the attached image. (If there is more than one image, they are pages of the same answer: read them in order, first to last.) " +
      (photo.question ? "A picture of the question comes first, then " : "There ") + (photo.question ? "" : (photo.photos === 1 ? "is " : "are ")) +
      photo.photos + " photo" + (photo.photos === 1 ? "" : "s") + " of their answer, in order, each under a dark label that says which photo it is. " +
      "Read every part carefully before marking. If any part is unreadable, say which part instead of guessing.";
    return answer ? answer + "\n\n" + text.replace("The student's handwritten answer is in", "The student also attached handwritten work in") : text;
  }


  /**
   * The prompt for a whole paper and one anonymous candidate.
   * paper = { unit, title, questions: [q] }; answers = { id: { text, photos: n } };
   * pages = number of unlabelled whole-page photos (a paper sat on paper and handed in as photos).
   */
  function paper(p, answers, pages) {
    var total = p.questions.reduce(function (n, q) { return n + q.marks; }, 0);
    var anyPhotos = p.questions.some(function (q) { return answers[q.id] && answers[q.id].photos; });
    var lines = [
      "You are an experienced WJEC examiner for " + UNITS[p.unit].name + ".",
      "Mark this candidate's answers to a " + p.questions.length + "-question practice paper (\"" + p.title + "\", " + total + " marks) strictly against the official WJEC mark schemes below. Mark each question separately. Only award marks for points in the mark scheme (or clearly equivalent to them), and do not go over the maximum for any part or question. The candidate is anonymous: call them \"the candidate\".",
      "",
      "About the mark schemes: " + PDF_NOTE.slice(1, -1),
      NOTATION
    ];
    if (pages) {
      lines.push("The candidate sat this paper on paper. Their handwritten answers are in the attached images: " + pages + " photographed page" + (pages === 1 ? "" : "s") + " of the whole paper, in order. Use the question numbers the candidate wrote to match each answer to its question (Question 1 below is the first question on this paper, and so on). If you cannot find an answer to a question, say so and award 0. If any part is unreadable, say which part instead of guessing.");
    } else if (anyPhotos) {
      lines.push("Some answers are handwritten and are in the attached image(s). Each photo sits under a dark label saying which question it belongs to, for example \"Question 3, photo 1\". If there is more than one image, read them in order. If any part is unreadable, say which part instead of guessing.");
    }
    p.questions.forEach(function (q, i) {
      var n = i + 1, a = answers[q.id] || {};
      lines.push("", "=== QUESTION " + n + " (" + q.year + " paper, Question " + q.q + ", " + q.marks + " marks) ===", q.text,
        "", "--- Mark scheme for Question " + n + " ---", q.msText || "(not available)");
      var g = booleanGuidance(q);
      if (g) lines.push("", g.trim());
      lines.push("", "--- Candidate's answer to Question " + n + " ---");
      if (pages) lines.push("In the attached page photos.");
      else {
        var parts = [];
        if (a.text) parts.push(a.text);
        if (a.photos) parts.push("Handwritten work: see the attached image" + (a.photos > 1 ? "s" : "") + " labelled \"Question " + n + "\" (" + a.photos + " photo" + (a.photos > 1 ? "s" : "") + ").");
        lines.push(parts.length ? parts.join("\n\n") : "(No answer given. Award 0.)");
      }
    });
    lines.push("", "=== PLEASE RESPOND WITH ===",
      "For each question in order: the mark for each part and the question total; the mark scheme points matched; the points missed. If a question is marked using bands (extended response), state the band and explain why.",
      "Then three specific things the candidate should work on, based on the whole paper.",
      "End with this block exactly, one line per question, so the marks can be recorded:",
      "MARKS");
    p.questions.forEach(function (q, i) { lines.push("Q" + (i + 1) + ": X/" + q.marks); });
    lines.push("TOTAL: X/" + total);
    return lines.join("\n");
  }

  /** Read the MARKS block from an AI reply. Returns [score or null] per question (capped at its marks). */
  function parseMarks(text, questions) {
    var out = questions.map(function () { return null; });
    var re = /^\W*Q(?:uestion)?\s*(\d+)\s*[:=\-–]\s*(\d+(?:\.\d+)?)\s*(?:\/|out of)\s*(\d+)/gim, m;
    while ((m = re.exec(String(text || "")))) {
      var i = Number(m[1]) - 1;
      if (i >= 0 && i < out.length) out[i] = Math.max(0, Math.min(questions[i].marks, Math.round(Number(m[2]))));
    }
    return out;
  }

  window.ExamPrompt = { UNITS: UNITS, single: single, paper: paper, parseMarks: parseMarks, isBooleanSimplification: isBooleanSimplification };
})();
