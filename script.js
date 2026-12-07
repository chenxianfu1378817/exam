(function () {
  const app = document.getElementById("app");
  const exams = window.EXAMS || [];
  const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
  const storeKey = (id, mode) => `exam-progress:${id}:${mode}`;
  let state = null;
  const isPending = q => q.reviewStatus === "pending";
  const isScorable = q => q.answer.length > 0 && !isPending(q);

  function save() {
    if (!state) return;
    const hasAnswers = Object.keys(state.answers || {}).length > 0;
    const hasProgress = hasAnswers || state.index > 0 || state.submitted;
    if (!hasProgress) {
      localStorage.removeItem(storeKey(state.exam.id, state.mode));
      return;
    }
    localStorage.setItem(storeKey(state.exam.id, state.mode), JSON.stringify({
      index: state.index,
      answers: state.answers,
      confirmed: state.confirmed,
      startAt: state.startAt,
      submitted: state.submitted,
      duration: state.duration || 0,
    }));
  }

  function load(exam, mode) {
    try { return JSON.parse(localStorage.getItem(storeKey(exam.id, mode)) || "null"); }
    catch { return null; }
  }

  function clearCurrentProgress() {
    if (!state) return;
    const modeName = state.mode === "practice" ? "练习模式" : "考试模式";
    if (!confirm(`确定清除本卷${modeName}的历史答题吗？`)) return;
    localStorage.removeItem(storeKey(state.exam.id, state.mode));
    state = {
      exam: state.exam,
      mode: state.mode,
      index: 0,
      answers: {},
      confirmed: {},
      startAt: Date.now(),
      submitted: false,
      duration: 0,
    };
    renderQuiz();
  }

  function fmtTime(sec) {
    sec = Math.max(0, Math.floor(sec));
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    return h ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
  }

  function equalAnswer(a, b) {
    return [...(a || [])].sort().join("") === [...(b || [])].sort().join("");
  }

  function sectionLabel(q) {
    if (q.type === "judge") return "判断题";
    if (q.type === "multiple") return (q.section || "").includes("不定项") ? "不定项选择题" : "多选题";
    return "单选题";
  }

  function optionsFor(q) {
    if (q.type === "judge" && (!q.options || !q.options.length)) {
      return [
        { key: "A", text: "正确" },
        { key: "B", text: "错误" },
      ];
    }
    return q.options || [];
  }

  function formatAnswer(q, letters) {
    const selected = letters || [];
    if (!selected.length) return "未答";
    const options = optionsFor(q);
    return selected.map(key => {
      const opt = options.find(item => item.key === key);
      return opt ? `${key}. ${opt.text}` : key;
    }).join("；");
  }

  function formatCorrectAnswer(q) {
    if (!q.answer.length) return "原文件未提供";
    return `<span class="${isPending(q) ? "answer-reference" : "answer-correct"}">${escapeHtml(formatAnswer(q, q.answer))}</span>`;
  }

  function formatReviewNote(q, showDetails) {
    if (!q.reviewNote) return "";
    if (!showDetails) return isPending(q) ? '<div class="feedback">本题题意或参考答案待核对，暂不判对错、不计分；原作答记录仍保留。</div>' : "";
    const links = (q.reviewSources || []).map((url, i) => ` <a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">核对来源${i + 1}</a>`).join("");
    return `<div class="feedback">${escapeHtml(q.reviewNote)}${links}</div>`;
  }

  function formatSourceNote(q, showDetails) {
    if (!q.sourceChecked || !showDetails) return "";
    const sourceMethod = q.sourceMethod === "blue-option-shading" ? "答案蓝色底纹标记" : "参考答案表";
    if (!q.sourceOriginal && equalAnswer(q.answer, q.sourceAnswer)) {
      return `<p class="sub">已与原卷正文、选项及${sourceMethod}核对。${isPending(q) ? "原卷同样存在该内容疑点，仍需指定教材或命题方确认。" : ""}</p>`;
    }
    const original = q.sourceOriginal;
    const sourceQuestion = original ? { ...q, options: original.options } : q;
    return `<div class="feedback"><strong>${q.sourceMethod === "blue-option-shading" ? "原卷蓝色标记答案" : "原卷参考答案"}：</strong>${escapeHtml(formatAnswer(sourceQuestion, q.sourceAnswer))}<p class="sub">本站已标明修订内容；原卷参考答案与本站修订答案分别保留。</p>${original ? `<details><summary>查看原卷题干与选项</summary><div class="context">${escapeHtml(original.stem)}${original.options.map(opt => `<br>${escapeHtml(opt.key)}. ${escapeHtml(opt.text)}`).join("")}</div></details>` : ""}</div>`;
  }

  function renderHome() {
    state = null;
    app.innerHTML = `<div class="topbar"><h1 class="title">心理咨询师四级题库</h1><p class="sub">选择试卷后进入逐题答题。练习模式单选即看答案，多选确认后看答案；考试模式交卷后评分和回顾错题。原卷已核对表示转录核对；带 * 的题内容仍存疑，暂不计分。</p></div><section class="home-grid"></section>`;
    const grid = app.querySelector(".home-grid");
    exams.forEach(exam => {
      const savedPractice = load(exam, "practice");
      const savedExam = load(exam, "exam");
      const card = document.createElement("article");
      card.className = "exam-card";
      card.innerHTML = `
        <h2>${escapeHtml(exam.title)}</h2>
        <div class="meta">
          <span class="pill">${exam.questions.length} 题</span>
          <span class="pill">${exam.sourceVerification ? `原卷已核对 ${exam.sourceVerification.questionCount} 题` : "原卷尚未提供"}</span>
          <span class="pill">${exam.questions.filter(isScorable).length} 题可评分</span>
          ${exam.questions.some(isPending) ? `<span class="pill">${exam.questions.filter(isPending).length} 题答案待核对</span>` : ""}
          ${savedPractice || savedExam ? '<span class="pill">有本机进度</span>' : ""}
        </div>
        <div class="actions">
          <button class="btn primary" data-mode="practice">练习模式</button>
          <button class="btn" data-mode="exam">考试模式</button>
        </div>`;
      card.querySelectorAll("button").forEach(btn => btn.addEventListener("click", () => startExam(exam, btn.dataset.mode)));
      grid.appendChild(card);
    });
  }

  function startExam(exam, mode) {
    const old = load(exam, mode) || {};
    const answers = {};
    const confirmed = {};
    exam.questions.forEach(q => {
      const keys = optionsFor(q).map(opt => opt.key);
      const saved = old.answers?.[q.number];
      if (!Array.isArray(saved)) return;
      const valid = [...new Set(saved.filter(key => keys.includes(key)))];
      if (valid.length) answers[q.number] = q.type === "multiple" ? valid : valid.slice(0, 1);
      if (valid.length && old.confirmed?.[q.number] === true) confirmed[q.number] = true;
    });
    state = {
      exam,
      mode,
      index: Number.isInteger(old.index) ? Math.max(0, Math.min(exam.questions.length - 1, old.index)) : 0,
      answers,
      confirmed,
      startAt: Number.isFinite(old.startAt) && old.startAt > 0 ? old.startAt : Date.now(),
      submitted: old.submitted || false,
      duration: Number.isFinite(old.duration) ? Math.max(0, old.duration) : 0,
    };
    if (state.submitted) renderResult();
    else renderQuiz();
  }

  function elapsed() {
    if (!state) return 0;
    if (state.submitted) return state.duration || 0;
    return Math.floor((Date.now() - state.startAt) / 1000);
  }

  function renderQuiz() {
    const q = state.exam.questions[state.index];
    const selected = state.answers[q.number] || [];
    const answered = Object.keys(state.answers).length;
    const isPractice = state.mode === "practice";
    const isMultiple = q.type === "multiple";
    const canReveal = isPractice && selected.length && q.answer.length && (!isMultiple || state.confirmed[q.number]);
    const answeredCorrect = equalAnswer(selected, q.answer);
    const pending = isPending(q);
    app.innerHTML = `
      <div class="topbar">
        <div class="row"><button class="btn ghost" id="back">返回</button><strong id="timer">${fmtTime(elapsed())}</strong></div>
        <p class="sub">${escapeHtml(state.exam.title)}</p>
        <div class="status"><span>${state.mode === "practice" ? "练习模式" : "考试模式"}</span><span>第 ${state.index + 1} / ${state.exam.questions.length} 题</span><span>已答 ${answered}</span></div>
        <div class="progress"><span style="width:${(answered / state.exam.questions.length) * 100}%"></span></div>
      </div>
      <section class="quiz-shell">
        <article class="panel">
          ${q.context ? `<div class="context">${escapeHtml(q.context)}</div>` : ""}
          <div class="status">${q.sourceChecked ? `<span>${q.sourceOriginal ? "原卷已核对 · 本站修订题" : "原卷已核对"}</span>` : ""}${pending ? "<span>待核对 · 暂不计分</span>" : ""}<span>${sectionLabel(q)}</span><span>${q.type === "multiple" ? ((q.section || "").includes("不定项") ? "可选一项或多项" : "可多选") : "选一项"}</span></div>
          <div class="question-title">${q.number}. ${escapeHtml(q.stem)}</div>
          <div class="options"></div>
          ${isPractice && isMultiple && q.answer.length ? `<div class="actions"><button class="btn primary" id="confirmAnswer" ${selected.length ? "" : "disabled"}>确认答案</button><span class="sub">选完所有选项后，再确认答案；可再次点击取消勾选。</span></div>` : ""}
          <div class="feedback ${canReveal ? (pending ? "" : (answeredCorrect ? "ok" : "bad")) : "hidden"}">
            ${canReveal ? (pending ? `${q.sourceChecked ? "原卷参考答案" : "现存题库参考答案"}（内容待核对，不判对错）：${formatCorrectAnswer(q)}` : `${answeredCorrect ? "回答正确" : "回答错误"}。正确答案：${formatCorrectAnswer(q)}${q.explanation ? "。解析：" + escapeHtml(q.explanation) : "。原文未提供解析。"}`) : ""}
          </div>
          ${formatReviewNote(q, canReveal)}
          ${formatSourceNote(q, canReveal)}
          ${!q.answer.length ? '<div class="feedback">这道题在原 Word 文件中没有提供答案，网站只保存作答记录。</div>' : ""}
        </article>
        <article class="panel">
          <div class="row"><strong>题号导航</strong><button class="btn ghost" id="toggleSheet">展开</button></div>
          <p class="sub">当前第 ${state.index + 1} 题，已答 ${answered} 题。需要跳题时再展开题号；带 * 的题答案待核对，暂不计分。</p>
          <div class="sheet hidden" id="sheet"></div>
        </article>
        <article class="panel">
          <div class="row"><strong>本卷记录</strong><button class="btn warn" id="clearProgress">清除记录</button></div>
          <p class="sub">只清除这套卷在当前模式下保存在本机的作答记录。</p>
        </article>
      </section>
      <nav class="nav">
        <button class="btn" id="prev">上一题</button>
        <button class="btn" id="next">下一题</button>
        <button class="btn primary" id="submit">${state.index === state.exam.questions.length - 1 ? "交卷" : "交卷"}</button>
      </nav>`;
    const opts = app.querySelector(".options");
    optionsFor(q).forEach(opt => {
      const chosen = selected.includes(opt.key);
      const good = canReveal && !pending && q.answer.includes(opt.key);
      const bad = canReveal && !pending && chosen && !q.answer.includes(opt.key);
      const btn = document.createElement("button");
      btn.className = `option ${chosen ? "selected" : ""} ${good ? "correct" : ""} ${bad ? "wrong" : ""}`;
      btn.setAttribute("aria-pressed", String(chosen));
      btn.innerHTML = `<span class="key">${escapeHtml(opt.key)}</span><span>${escapeHtml(opt.text)}</span>`;
      btn.addEventListener("click", () => choose(q, opt.key));
      opts.appendChild(btn);
    });
    const confirmAnswer = app.querySelector("#confirmAnswer");
    if (confirmAnswer) confirmAnswer.onclick = () => {
      state.confirmed[q.number] = true;
      save();
      renderQuiz();
    };
    const sheet = app.querySelector("#sheet");
    state.exam.questions.forEach((item, i) => {
      const btn = document.createElement("button");
      btn.className = `qnum ${state.answers[item.number]?.length ? "done" : ""} ${i === state.index ? "current" : ""}`;
      btn.textContent = item.number + (isPending(item) ? "*" : "");
      if (isPending(item)) btn.title = "参考答案待核对，暂不计分";
      btn.addEventListener("click", () => { state.index = i; save(); renderQuiz(); });
      sheet.appendChild(btn);
    });
    app.querySelector("#back").onclick = renderHome;
    app.querySelector("#prev").onclick = () => move(-1);
    app.querySelector("#next").onclick = () => move(1);
    app.querySelector("#submit").onclick = submit;
    app.querySelector("#clearProgress").onclick = clearCurrentProgress;
    app.querySelector("#toggleSheet").onclick = (event) => {
      sheet.classList.toggle("hidden");
      event.currentTarget.textContent = sheet.classList.contains("hidden") ? "展开" : "收起";
    };
    app.querySelector("#prev").disabled = state.index === 0;
    app.querySelector("#next").disabled = state.index === state.exam.questions.length - 1;
    save();
  }

  function choose(q, key) {
    const list = state.answers[q.number] || [];
    if (q.type === "multiple") {
      state.answers[q.number] = list.includes(key) ? list.filter(x => x !== key) : [...list, key];
    } else {
      state.answers[q.number] = [key];
    }
    delete state.confirmed[q.number];
    if (!state.answers[q.number].length) delete state.answers[q.number];
    save();
    renderQuiz();
  }

  function move(delta) {
    state.index = Math.max(0, Math.min(state.exam.questions.length - 1, state.index + delta));
    save();
    renderQuiz();
  }

  function submit() {
    state.duration = elapsed();
    state.submitted = true;
    save();
    renderResult();
  }

  function renderResult() {
    const qs = state.exam.questions;
    const scorable = qs.filter(isScorable);
    const pendingCount = qs.filter(isPending).length;
    const correct = scorable.filter(q => equalAnswer(state.answers[q.number] || [], q.answer)).length;
    const wrong = scorable.filter(q => (state.answers[q.number] || []).length && !equalAnswer(state.answers[q.number] || [], q.answer));
    const unanswered = qs.filter(q => !(state.answers[q.number] || []).length);
    const weights = scorable.map(q => {
      const match = (q.section || "").match(/每题\s*([0-9]+(?:\.[0-9]+)?)\s*分/);
      return match ? Number(match[1]) : null;
    });
    const weighted = weights.length > 0 && weights.every(weight => weight !== null);
    const score = weighted ? Math.round(scorable.reduce((sum, q, i) => sum + (equalAnswer(state.answers[q.number] || [], q.answer) ? weights[i] : 0), 0) * 100) / 100 : (scorable.length ? Math.round(correct / scorable.length * 100) : null);
    const totalScore = Math.round(weights.reduce((sum, weight) => sum + (weight || 0), 0) * 100) / 100;
    app.innerHTML = `
      <div class="topbar"><button class="btn ghost" id="home">返回首页</button><h1 class="title">交卷结果</h1><p class="sub">${escapeHtml(state.exam.title)}</p></div>
      <section class="panel">
        <div class="result-score">${score === null ? "--" : score}${weighted ? " 分" : "% 正确率"}</div>
        <div class="status">${weighted ? `<span>可评分满分 ${totalScore} 分</span>` : ""}<span>用时 ${fmtTime(state.duration)}</span><span>正确 ${correct}</span><span>可评分 ${scorable.length}</span><span>未答 ${unanswered.length}</span><span>待核对 ${pendingCount}</span></div>
        ${pendingCount ? `<p class="sub">${pendingCount} 道题的题意或参考答案待核对，暂不参与判错和计分；原作答记录仍保留。</p>` : ""}
      </section>
      <section class="panel">
        <div class="row"><strong>错题回顾</strong><button class="btn" id="again">继续答题</button></div>
        <div class="review-list"></div>
      </section>`;
    const list = app.querySelector(".review-list");
    const review = wrong.length ? wrong : (scorable.length ? [] : qs.filter(q => (state.answers[q.number] || []).length));
    if (!review.length) {
      list.innerHTML = `<div class="feedback">${scorable.length ? (unanswered.length ? "已作答题目没有错题，仍有未答题。" : "没有错题。") : (pendingCount ? "本卷参考答案待核对，暂不生成对错判定。" : "这套原文件未提供答案，无法生成错题判定。")}</div>`;
    } else {
      review.forEach(q => {
        const item = document.createElement("div");
        item.className = "review-item";
        item.innerHTML = `<strong>${q.number}. ${escapeHtml(q.stem)}</strong><br>你的答案：${escapeHtml(formatAnswer(q, state.answers[q.number] || []))}<br>正确答案：${formatCorrectAnswer(q)}${q.explanation ? "<br>解析：" + escapeHtml(q.explanation) : ""}${formatReviewNote(q, true)}${formatSourceNote(q, true)}`;
        list.appendChild(item);
      });
    }
    app.querySelector("#home").onclick = renderHome;
    app.querySelector("#again").onclick = () => {
      state.startAt = Date.now() - (state.duration || 0) * 1000;
      state.submitted = false;
      save();
      renderQuiz();
    };
  }

  setInterval(() => {
    if (state && !state.submitted) {
      const timer = document.getElementById("timer");
      if (timer) timer.textContent = fmtTime(elapsed());
    }
  }, 1000);

  renderHome();
})();
