(function () {
  const app = document.getElementById("app");
  const exams = window.EXAMS || [];
  const storeKey = (id, mode) => `exam-progress:${id}:${mode}`;
  let state = null;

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
    if (q.type === "multiple") return "多选题";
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
    return `<span class="answer-correct">${formatAnswer(q, q.answer)}</span>`;
  }

  function renderHome() {
    state = null;
    app.innerHTML = `<div class="topbar"><h1 class="title">心理咨询师四级题库</h1><p class="sub">选择试卷后进入逐题答题。练习模式即时看答案；考试模式交卷后评分和回顾错题。</p></div><section class="home-grid"></section>`;
    const grid = app.querySelector(".home-grid");
    exams.forEach(exam => {
      const savedPractice = load(exam, "practice");
      const savedExam = load(exam, "exam");
      const card = document.createElement("article");
      card.className = "exam-card";
      card.innerHTML = `
        <h2>${exam.title}</h2>
        <div class="meta">
          <span class="pill">${exam.questions.length} 题</span>
          <span class="pill">${exam.answerCount ? "可自动评分" : "原文件未提供答案"}</span>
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
    state = {
      exam,
      mode,
      index: old.index || 0,
      answers: old.answers || {},
      confirmed: old.confirmed || {},
      startAt: old.startAt || Date.now(),
      submitted: old.submitted || false,
      duration: old.duration || 0,
    };
    renderQuiz();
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
    app.innerHTML = `
      <div class="topbar">
        <div class="row"><button class="btn ghost" id="back">返回</button><strong id="timer">${fmtTime(elapsed())}</strong></div>
        <p class="sub">${state.exam.title}</p>
        <div class="status"><span>${state.mode === "practice" ? "练习模式" : "考试模式"}</span><span>第 ${state.index + 1} / ${state.exam.questions.length} 题</span><span>已答 ${answered}</span></div>
        <div class="progress"><span style="width:${(answered / state.exam.questions.length) * 100}%"></span></div>
      </div>
      <section class="quiz-shell">
        <article class="panel">
          ${q.context ? `<div class="context">${q.context}</div>` : ""}
          <div class="status"><span>${sectionLabel(q)}</span><span>${q.type === "multiple" ? "可多选" : "选一项"}</span></div>
          <div class="question-title">${q.number}. ${q.stem}</div>
          <div class="options"></div>
          ${isPractice && isMultiple && q.answer.length ? `<div class="actions"><button class="btn primary" id="confirmAnswer" ${selected.length ? "" : "disabled"}>确认答案</button><span class="sub">选完所有选项后，再确认答案；可再次点击取消勾选。</span></div>` : ""}
          <div class="feedback ${canReveal ? (answeredCorrect ? "ok" : "bad") : "hidden"}">
            ${canReveal ? `${answeredCorrect ? "回答正确" : "回答错误"}。正确答案：${formatCorrectAnswer(q)}${q.explanation ? "。解析：" + q.explanation : "。原文未提供解析。"}` : ""}
          </div>
          ${!q.answer.length ? '<div class="feedback">这道题在原 Word 文件中没有提供答案，网站只保存作答记录。</div>' : ""}
        </article>
        <article class="panel">
          <div class="row"><strong>题号导航</strong><button class="btn ghost" id="toggleSheet">展开</button></div>
          <p class="sub">当前第 ${state.index + 1} 题，已答 ${answered} 题。需要跳题时再展开题号。</p>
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
      const good = canReveal && q.answer.includes(opt.key);
      const bad = canReveal && chosen && !q.answer.includes(opt.key);
      const btn = document.createElement("button");
      btn.className = `option ${chosen ? "selected" : ""} ${good ? "correct" : ""} ${bad ? "wrong" : ""}`;
      btn.setAttribute("aria-pressed", String(chosen));
      btn.innerHTML = `<span class="key">${opt.key}</span><span>${opt.text}</span>`;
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
      btn.textContent = item.number;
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
    state.submitted = true;
    state.duration = elapsed();
    save();
    renderResult();
  }

  function renderResult() {
    const qs = state.exam.questions;
    const scorable = qs.filter(q => q.answer.length);
    const correct = scorable.filter(q => equalAnswer(state.answers[q.number] || [], q.answer)).length;
    const wrong = scorable.filter(q => (state.answers[q.number] || []).length && !equalAnswer(state.answers[q.number] || [], q.answer));
    const unanswered = qs.filter(q => !(state.answers[q.number] || []).length);
    app.innerHTML = `
      <div class="topbar"><button class="btn ghost" id="home">返回首页</button><h1 class="title">交卷结果</h1><p class="sub">${state.exam.title}</p></div>
      <section class="panel">
        <div class="result-score">${scorable.length ? Math.round((correct / scorable.length) * 100) : "--"} 分</div>
        <div class="status"><span>用时 ${fmtTime(state.duration)}</span><span>正确 ${correct}</span><span>可评分 ${scorable.length}</span><span>未答 ${unanswered.length}</span></div>
      </section>
      <section class="panel">
        <div class="row"><strong>错题回顾</strong><button class="btn" id="again">继续答题</button></div>
        <div class="review-list"></div>
      </section>`;
    const list = app.querySelector(".review-list");
    const review = wrong.length ? wrong : (scorable.length ? [] : qs.filter(q => (state.answers[q.number] || []).length));
    if (!review.length) {
      list.innerHTML = `<div class="feedback">${scorable.length ? "没有错题。" : "这套原文件未提供答案，无法生成错题判定。"}</div>`;
    } else {
      review.forEach(q => {
        const item = document.createElement("div");
        item.className = "review-item";
        item.innerHTML = `<strong>${q.number}. ${q.stem}</strong><br>你的答案：${formatAnswer(q, state.answers[q.number] || [])}<br>正确答案：${formatCorrectAnswer(q)}${q.explanation ? "<br>解析：" + q.explanation : ""}`;
        list.appendChild(item);
      });
    }
    app.querySelector("#home").onclick = renderHome;
    app.querySelector("#again").onclick = renderQuiz;
  }

  setInterval(() => {
    if (state && !state.submitted) {
      const timer = document.getElementById("timer");
      if (timer) timer.textContent = fmtTime(elapsed());
    }
  }, 1000);

  renderHome();
})();
