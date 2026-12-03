/* =====================================================================
   InsightMate — app (screens and flow)
   setup → brief → viva (answer → clarify → [practice: feedback + drills]) → review → report
   ===================================================================== */
(function () {
  const CFG = window.IM_CONFIG, RUBRIC = window.IM_RUBRIC, CASES = window.IM_CASES, NATION = window.IM_NATION;
  const { Proxy, Azure, Demo, store } = window.IMServices;
  const AN = window.IMAnalysis, CO = window.IMCoach, AU = window.IMAudio;
  const app = document.getElementById("app");

  const S = { step: "setup", name: "", caseIdx: 0, mode: "practice", readAloud: true, qi: 0,
    demo: !CFG.proxyUrl, answers: {}, covered: {}, rubricSel: {}, conn: null };
  let tick = null, live = null; // live = active capture controller

  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmt = s => { const a = Math.abs(Math.round(s)); return (s < 0 ? "+" : "") + Math.floor(a / 60) + ":" + String(a % 60).padStart(2, "0"); };
  const C = () => CASES[S.caseIdx];
  const Q = () => C().questions[S.qi];
  const $ = id => document.getElementById(id);
  const ans = q => S.answers[q.id] || (S.answers[q.id] = { attempts: [], clarifications: [], drills: [], time: 0 });

  /* ---------- soundwave brand strip ---------- */
  (function wave() {
    const svg = $("wave"); const n = 120; let bars = "";
    for (let i = 0; i < n; i++) { const h = 3 + Math.abs(Math.sin(i * 0.37) * Math.cos(i * 0.11)) * 12; bars += `<rect x="${i * 10 + 3}" y="${9 - h / 2}" width="4" height="${h}" rx="2" fill="url(#g)"/>`; }
    svg.setAttribute("viewBox", `0 0 ${n * 10} 18`);
    svg.innerHTML = `<defs><linearGradient id="g" x1="0" x2="1"><stop offset="0" stop-color="#006D6A"/><stop offset=".5" stop-color="#19A857"/><stop offset="1" stop-color="#A8E000"/></linearGradient></defs>${bars}`;
  })();
  const AVATAR = `<div class="avatar" aria-hidden="true"><svg viewBox="0 0 26 26"><g fill="#fff">${[4, 8, 12, 16, 20].map((x, i) => `<rect x="${x}" y="${13 - [4, 8, 11, 7, 3][i]}" width="2.6" height="${[4, 8, 11, 7, 3][i] * 2}" rx="1.3"/>`).join("")}</g></svg></div>`;

  function stopAll() {
    clearInterval(tick); tick = null; AU.stopPlayback();
    if (window.speechSynthesis) speechSynthesis.cancel();
    if (live) { try { live.abort && live.abort(); } catch (_) {} live = null; }
  }
  function go(step) { stopAll(); S.step = step; render(); window.scrollTo({ top: 0, behavior: "smooth" }); }

  function stepsBar() {
    const order = [["setup", "Start"], ["brief", "Case"], ["viva", "Viva"], ["review", "Self-check"], ["report", "Report"]];
    const cur = order.findIndex(o => o[0] === S.step);
    return `<div class="steps no-print">${order.map((o, i) => `<div class="step ${i < cur ? "done" : i === cur ? "on" : ""}"><i></i>${o[1]}</div>`).join("")}</div>`;
  }
  function startTimer(sec, el) {
    let left = sec; const paint = () => { el.textContent = fmt(left); el.classList.toggle("over", left < 0); };
    paint(); tick = setInterval(() => { left--; paint(); }, 1000);
    return () => { clearInterval(tick); tick = null; el.classList.add("paused"); return sec - left; };
  }

  /* ---------- capture: Azure + mic, or Demo ---------- */
  async function capture({ reference = "", demoMarkup = null, onLevel }) {
    if (S.demo) {
      return { async stop() { return { result: Demo.build(demoMarkup || reference || "…"), samples: null, frames: null }; }, abort() {} };
    }
    const az = await Azure.start({ reference });
    const rec = new AU.Recorder();
    await rec.start({ onChunk: s => az.write(s), onLevel });
    let done = false;
    return {
      async stop() {
        done = true;
        const samples = await rec.stop();
        const result = await az.finish();
        const frames = AU.analyseFrames(samples);
        return { result, samples, frames };
      },
      abort() { if (!done) { rec.stop(); az.finish().catch(() => {}); } }
    };
  }

  /* Record button helper. onDone receives {result, samples, frames}. */
  function recButton(el, { label = "Start speaking", reference = "", demoMarkup = null, demoLabel = null, onDone }) {
    const meter = el.querySelector(".meter i");
    const btn = el.querySelector("button.rec");
    const status = el.querySelector(".status");
    btn.textContent = S.demo ? (demoLabel || "▶ Use sample (demo)") : "● " + label;
    btn.onclick = async () => {
      if (S.demo) { status.innerHTML = `<span class="spinner"></span>Analysing…`; const out = await (await capture({ reference, demoMarkup })).stop(); status.textContent = ""; return onDone(out); }
      if (!live) {
        btn.disabled = true; status.innerHTML = `<span class="spinner"></span>Connecting…`;
        try {
          live = await capture({ reference, onLevel: v => meter && (meter.style.width = Math.round(v * 100) + "%") });
          btn.disabled = false; btn.classList.add("live"); btn.textContent = "■ Finish"; status.textContent = "Listening…";
        } catch (e) {
          live = null; btn.disabled = false;
          status.innerHTML = `<span style="color:var(--warn)">${esc(micError(e))}</span>`;
        }
      } else {
        const c = live; live = null;
        btn.disabled = true; btn.classList.remove("live"); if (meter) meter.style.width = "0";
        status.innerHTML = `<span class="spinner"></span>Analysing your speech…`;
        try { const out = await c.stop(); status.textContent = ""; btn.disabled = false; btn.textContent = "● " + label; onDone(out); }
        catch (e) { status.innerHTML = `<span style="color:var(--warn)">${esc(e.message || e)}</span>`; btn.disabled = false; btn.textContent = "● " + label; }
      }
    };
  }
  const recHTML = (extra = "") => `<div class="row rec-wrap"><button class="btn rec"></button><div class="meter"><i></i></div><span class="status hint"></span>${extra}</div>`;
  function micError(e) {
    const m = String(e && (e.name || e.message) || e);
    if (/NotAllowed|Permission/i.test(m)) return "Microphone access was blocked. Allow the microphone for this page and try again.";
    if (/NotFound/i.test(m)) return "No microphone found.";
    if (/origin|access code|401|403/i.test(m)) return "The InsightMate server refused the request: " + (e.message || m) + ". Check the access code on the start screen.";
    return "Couldn't start: " + (e.message || m);
  }

  /* ================= SETUP ================= */
  function renderSetup() {
    app.innerHTML = stepsBar() + `
    <div class="card">
      <div class="eyebrow">Practice viva voce</div>
      <h1>Speak clearly. Be understood.</h1>
      <p class="lede">Read a clinical case, then answer the examiner aloud. InsightMate listens to <b>how</b> you say it — your thought groups, pauses, prominence and discipline vocabulary — and helps you become easier to understand. If it doesn’t catch something, it will ask you, not guess.</p>
      <label class="field" for="nm">Your name (optional — appears on your report)</label>
      <input id="nm" type="text" value="${esc(S.name)}" placeholder="e.g. Alex Chen">
      <label class="field">Mode</label>
      <div class="pick two">
        <label class="opt"><input type="radio" name="mode" value="practice" ${S.mode === "practice" ? "checked" : ""}><div><b>Practice mode</b><small>Feedback after each answer, with listen–repeat drills.</small></div></label>
        <label class="opt"><input type="radio" name="mode" value="exam" ${S.mode === "exam" ? "checked" : ""}><div><b>Exam mode</b><small>Runs like the real viva. Feedback and drills at the end.</small></div></label>
      </div>
      <label class="field">Choose a case</label>
      <div class="pick">
        ${CASES.map((c, i) => `<label class="opt"><input type="radio" name="case" value="${i}" ${i === S.caseIdx ? "checked" : ""}>
          <div><b>${esc(c.title)}</b><small>${esc(c.unit)} · ${c.questions.length} questions · ${Math.round((c.readingSec || 120) / 60)} min reading</small><div>${esc(c.summary)}</div></div></label>`).join("")}
      </div>
      <label class="check"><input id="ra" type="checkbox" ${S.readAloud ? "checked" : ""}> <span>Examiner reads each question aloud</span></label>
      <h3>Connection</h3>
      <div id="conn"></div>
      <div class="actions"><span></span><button class="btn lime" id="go">Start case →</button></div>
    </div>
    <div class="card">
      <h3 style="margin-top:0">Before you start</h3>
      <ul style="margin:0;padding-left:20px">
        <li>Use a headset or a quiet room. Speak as you would to the examiner.</li>
        <li>Your audio is sent to Microsoft Azure for speech analysis. InsightMate does not save recordings; they stay in this browser tab until you close it.</li>
        <li>This is a sandpit build for testing. Don’t use real patient information.</li>
      </ul>
    </div>`;
    paintConn();
    $("go").onclick = () => {
      S.name = $("nm").value.trim();
      S.caseIdx = +document.querySelector("input[name=case]:checked").value;
      S.mode = document.querySelector("input[name=mode]:checked").value;
      S.readAloud = $("ra").checked;
      if (!S.demo) { const ac = $("ac"); if (ac) { Proxy.accessCode = ac.value.trim(); store.set("im-access", Proxy.accessCode); } }
      S.answers = {}; S.covered = {}; S.rubricSel = {}; S.qi = 0;
      go("brief");
    };
  }
  function paintConn() {
    const el = $("conn");
    if (!CFG.proxyUrl) {
      el.innerHTML = `<div class="notice"><b>Demo mode.</b> No InsightMate server is configured (<code>proxyUrl</code> in <code>config.js</code>), so answers use scripted sample speech to show how feedback works. See README to connect Azure.</div>`;
      return;
    }
    el.innerHTML = `
      <div class="row"><div class="grow"><label class="field" for="ac" style="margin-top:0">Access code (from your teacher)</label><input id="ac" type="password" value="${esc(Proxy.accessCode)}" autocomplete="off"></div>
      <button class="btn ghost small" id="test" style="margin-top:22px">Test connection</button></div>
      <label class="check"><input id="dm" type="checkbox" ${S.demo ? "checked" : ""}> <span>Use Demo mode instead (scripted sample speech, no microphone)</span></label>
      <div id="connres" class="hint"></div>`;
    $("dm").onchange = e => (S.demo = e.target.checked);
    $("test").onclick = async () => {
      Proxy.accessCode = $("ac").value.trim(); store.set("im-access", Proxy.accessCode);
      $("connres").innerHTML = `<span class="spinner"></span>Checking…`;
      try {
        const h = await Proxy.health();
        $("connres").innerHTML = `<div class="notice ok">Connected. Speech: ${h.speech ? "✓" : "✗ not configured"} · AI coach: ${h.llm ? "✓" : "✗ not configured (rule-based feedback only)"}</div>`;
      } catch (e) { $("connres").innerHTML = `<div class="notice err">${esc(e.message)}</div>`; }
    };
  }

  /* ================= BRIEF ================= */
  function caseSheet(c) {
    const b = c.briefing;
    return `<div class="case-sheet"><p><b>Patient:</b> ${esc(b.patient)}</p><p><b>Background:</b> ${esc(b.background)}</p><p><b>Presentation:</b> ${esc(b.presentation)}</p>
      <div class="vitals">${b.vitals.map(v => `<div class="vital ${v.flag ? "flag" : ""}"><span>${esc(v.label)}</span><b>${esc(v.value)}</b></div>`).join("")}</div></div>`;
  }
  function renderBrief() {
    const c = C();
    app.innerHTML = stepsBar() + `
    <div class="card">
      <div class="row"><div class="grow"><div class="eyebrow">Reading time · ${S.mode === "exam" ? "Exam mode" : "Practice mode"}</div><h2>${esc(c.title)}</h2></div>
        <div style="text-align:center"><div class="timer" id="tm"></div><div class="timer-label">remaining</div></div></div>
      ${caseSheet(c)}
      <details class="more"><summary>Key terms you may need (${c.targetTerms.length})</summary>
        <p class="hint">Stressed syllable in capitals. Tap ▶ to hear a model.</p>
        <div class="row" style="gap:8px">${c.targetTerms.map((t, i) => `<button class="btn ghost small" data-t="${i}">▶ ${esc(t.term)} <span class="hint">${t.headWord ? "" : esc(AN.stressLabel(t.syllables, t.stress))}</span></button>`).join("")}</div>
      </details>
      <div class="actions"><button class="btn ghost" id="back">← Back</button><button class="btn lime" id="go">I’m ready — begin viva →</button></div>
    </div>`;
    startTimer(c.readingSec || 120, $("tm"));
    document.querySelectorAll("[data-t]").forEach(b => b.onclick = () => CO.say({ chunks: [c.targetTerms[+b.dataset.t].term], demo: S.demo }));
    $("back").onclick = () => go("setup");
    $("go").onclick = () => { S.qi = 0; go("viva"); };
  }

  /* ================= VIVA ================= */
  function renderViva() {
    const c = C(), q = Q(), a = ans(q);
    app.innerHTML = stepsBar() + `
    <div class="card">
      <div class="row"><div class="grow"><div class="eyebrow">Question ${S.qi + 1} of ${c.questions.length} · ${S.mode === "exam" ? "Exam mode" : "Practice mode"}</div>
        <span class="pill teal">Listener: ${esc(q.listener || "Examiner")}</span> <span class="pill">${q.register === "lay" ? "Plain language expected" : "Clinical language expected"}</span></div>
        <div style="text-align:center"><div class="timer" id="tm"></div><div class="timer-label">to answer</div></div></div>
      <div class="bubble examiner">${AVATAR}<div class="grow"><div class="who">Examiner</div><div class="q">${esc(q.prompt)}</div><div id="probe"></div></div></div>
      <div class="row no-print" style="margin-bottom:12px">
        <button class="btn small ghost" id="rep">🔊 Repeat question</button>
        ${q.probe ? `<button class="btn small ghost" id="pb">Examiner follow-up</button>` : ""}
        <details style="margin-left:auto"><summary class="hint" style="cursor:pointer">View case</summary><div style="margin-top:8px">${caseSheet(c)}</div></details>
      </div>
      <div id="stage"></div>
      <div class="actions">
        <button class="btn ghost" id="prev" ${S.qi === 0 ? "disabled" : ""}>← Previous</button>
        <button class="btn lime" id="next" ${a.A ? "" : "disabled"}>${S.qi === c.questions.length - 1 ? "Finish viva →" : "Next question →"}</button>
      </div>
    </div>`;
    const stopTimer = startTimer(q.timeSec || 180, $("tm"));
    const ask = () => CO.say({ chunks: [q.prompt], voice: CFG.examinerVoice, demo: S.demo });
    if (S.readAloud && !a.A) ask();
    $("rep").onclick = ask;
    if (q.probe) $("pb").onclick = () => { $("probe").innerHTML = `<div class="probe"><b>Follow-up:</b> ${esc(q.probe)}</div>`; CO.say({ chunks: [q.probe], voice: CFG.examinerVoice, demo: S.demo }); };
    $("prev").onclick = () => { S.qi--; go("viva"); };
    $("next").onclick = () => { if (S.qi < c.questions.length - 1) { S.qi++; go("viva"); } else go("review"); };

    if (a.A) { stopTimer(); return afterAnswer(q, a); }
    $("stage").innerHTML = `
      <p class="hint" style="margin-top:0">Press start, answer aloud, then press finish. Speak in clear thought groups — short phrases with a pause between ideas.</p>
      ${recHTML()}`;
    recButton($("stage"), { label: "Start answer", demoMarkup: q.demo, demoLabel: "▶ Use sample answer (demo)", onDone: async out => {
      a.time = stopTimer(); a.raw = out;
      a.A = AN.analyse(out.result, { frames: out.frames, caseData: c, question: q });
      afterAnswer(q, a);
    } });
  }

  /* after the answer: clarify first, then feedback (practice) or move on (exam) */
  function afterAnswer(q, a) {
    $("next").disabled = false;
    const pending = a.A.unclear.find(u => !u.handled);
    if (pending) return renderClarify(q, a, pending);
    if (S.mode === "exam") {
      $("stage").innerHTML = `<div class="bubble coach">${AVATAR}<div><div class="who">Examiner</div>Thank you. ${S.qi < C().questions.length - 1 ? "Let’s move to the next question." : "That’s the end of the viva."}</div></div>
        <p class="hint">Exam mode: your feedback will be in the report at the end.</p>`;
      return;
    }
    renderFeedback(q, a);
  }

  /* ---------- clarification (never guess) ---------- */
  function renderClarify(q, a, u) {
    const exam = S.mode === "exam";
    u.tries = u.tries || 0;
    const msg = CO.clarifyText(u, { exam });
    $("stage").innerHTML = `
      <div class="bubble coach">${AVATAR}<div class="grow"><div class="who">${exam ? "Examiner" : "InsightMate"}</div><div>${esc(msg)}</div>
        <div class="tx" style="margin-top:10px">${AN.annotate(a.A, { highlight: range(u.from, u.to) })}</div>
        <div class="legend">▒▒▒ = not clearly understood</div></div></div>
      ${recHTML(a.raw && a.raw.samples ? `<button class="btn ghost small" id="hear">▶ Hear what you said</button>` : "")}
      <div id="cres"></div>
      <div class="row" style="margin-top:8px"><button class="btn ghost small" id="skip">Skip — move on</button></div>`;
    CO.say({ chunks: [msg], voice: exam ? CFG.examinerVoice : CFG.coachVoice, demo: S.demo });
    if ($("hear")) $("hear").onclick = () => AU.playSpan(a.raw.samples, u.start, u.end);
    $("skip").onclick = () => { u.handled = true; a.clarifications.push({ u: snap(u, a), outcome: "skipped" }); afterAnswer(q, a); };
    const unclearWords = a.A.words.slice(u.from, u.to + 1).map(w => w.text).join(" ");
    recButton($("stage"), { label: "Say it again", demoMarkup: unclearWords, demoLabel: "▶ Say it again (demo)", onDone: out => {
      u.tries++;
      const R = AN.analyse(out.result, { frames: out.frames, caseData: C(), question: q });
      const clear = R.words.length && !R.unclear.length;
      if (clear) {
        const heard = R.words.map(w => w.text).join(" ");
        $("cres").innerHTML = `<div class="bubble coach">${AVATAR}<div class="grow">I heard: <b>“${esc(heard)}”</b>. Is that what you meant?
          <div class="row" style="margin-top:8px"><button class="btn small" id="yes">Yes</button><button class="btn small ghost" id="no">No</button></div></div></div>`;
        $("yes").onclick = () => { resolveUnclear(q, a, u, R.words, "repeated"); };
        $("no").onclick = () => typedPath(q, a, u);
      } else if (u.tries < 2) {
        $("cres").innerHTML = `<p class="hint">I still couldn’t catch it clearly. Try once more — a little slower, and keep the words in that phrase together.</p>`;
      } else typedPath(q, a, u);
    } });
  }
  const range = (a, b) => Array.from({ length: b - a + 1 }, (_, k) => a + k);
  const snap = (u, a) => ({ before: u.before, after: u.after, start: u.start, end: u.end });

  function typedPath(q, a, u) {
    const exam = S.mode === "exam";
    $("cres").innerHTML = `<div class="bubble coach">${AVATAR}<div class="grow">
      ${exam ? "Thanks. Please type what you said, so it can be noted for your feedback." : "Thanks for trying again. Please <b>type</b> what you meant to say. Then I can check exactly which sounds made it hard to understand."}
      <div class="row" style="margin-top:8px"><input type="text" id="typed" class="grow" placeholder="Type the words you said"><button class="btn small" id="ok">OK</button></div></div></div><div id="tres"></div>`;
    $("ok").onclick = () => {
      const typed = $("typed").value.trim(); if (!typed) return;
      if (exam) { a.clarifications.push({ u: snap(u, a), typed, outcome: "typed" }); u.handled = true; u.intended = typed; return afterAnswer(q, a); }
      $("tres").innerHTML = `<p>Now say <b>“${esc(typed)}”</b> once more, clearly.</p>${recHTML()}<div id="tout"></div>`;
      recButton($("tres"), { label: "Say it", reference: typed, demoMarkup: typed, demoLabel: "▶ Say it (demo)", onDone: out => {
        const R = AN.analyse(out.result, { frames: out.frames, caseData: C(), question: q });
        const weak = R.words.filter(w => (w.acc != null && w.acc < CFG.thresholds.lowAccuracy) || w.err === "Mispronunciation").sort((x, y) => (x.acc ?? 100) - (y.acc ?? 100));
        const iss = weak.length ? intelligibilityIssue(weak[0], typed, R) : null;
        a.clarifications.push({ u: snap(u, a), typed, outcome: "typed", weak: weak.map(w => ({ text: w.text, acc: w.acc,
          pv: w.peakVowel && w.peakVowel.acc != null && w.peakVowel.acc < CFG.thresholds.peakVowelAccuracy ? w.peakVowel.v : null })) });
        if (iss) a.A.issues.unshift(iss);
        resolveUnclear(q, a, u, typed.split(/\s+/).map(t => ({ text: t.toLowerCase().replace(/[^a-z0-9'-]/g, ""), conf: 1, acc: null, err: "None", syl: [], ph: [], punct: "" })), "typed");
      } });
    };
  }

  function intelligibilityIssue(w, typed, R) {
    // Segmental detail is given ONLY for the peak vowel, and only when this word was the prominent word.
    const pv = w.peakVowel && w.peakVowel.acc != null && w.peakVowel.acc < CFG.thresholds.peakVowelAccuracy ? w.peakVowel : null;
    const term = R.terms.find(o => o.wi === w.i);
    const stressBad = term && term.confident && !term.stressOk && term.realised != null;
    return { id: "intel-" + w.text, type: "accuracy", aspects: ["spoken"], rubric: "intelligibility", severity: 0.5,
      title: `Being understood: “${w.text}”`,
      evidence: `This was the word that was hardest to recognise (accuracy ${w.acc != null ? Math.round(w.acc) + "/100" : "low"})` +
        (stressBad ? `. Your strongest syllable was <b>${term.form.syllables[term.realised]}</b>; the expected stress is <b>${AN.stressLabel(term.form.syllables, term.form.stress)}</b>` : "") +
        (pv ? `. As the prominent word, its peak vowel /${pv.v}/ scored ${Math.round(pv.acc)}/100${pv.heard ? ` (closer to /${pv.heard}/)` : ""}` : "") + ".",
      impact: "This is the exact point where the listener lost the message. Fixing it has the biggest effect on being understood.",
      spans: [], wordIdx: [],
      drill: stressBad || (term && !pv) ? { kind: "stress", target: term.form.head, syllables: term.form.syllables, stress: term.form.stress, steps: [term.form.head, typed], text: typed, chunks: [typed], emphasis: [] }
        : pv ? { kind: "peakvowel", target: w.text, vowel: pv.v, heard: pv.heard, syllables: term ? term.form.syllables : undefined, stress: term ? term.form.stress : undefined, wordFirst: w.text, text: typed, chunks: [typed], emphasis: [w.text] }
        : { kind: "say", target: w.text, text: typed, chunks: [typed], emphasis: [w.text], wordFirst: w.text } };
  }

  function resolveUnclear(q, a, u, newWords, how) {
    // Replace the unclear stretch with the CONFIRMED words (student-confirmed or typed), then re-analyse.
    const old = a.A.words, span = old.slice(u.from, u.to + 1);
    const t0 = span[0].start, t1 = span[span.length - 1].end, d = (t1 - t0) / Math.max(1, newWords.length);
    const repl = newWords.map((w, k) => ({ text: w.text, start: t0 + k * d, end: t0 + (k + 1) * d, conf: 1, acc: w.acc ?? null, err: "None",
      syl: [], ph: [], punct: k === newWords.length - 1 ? (span[span.length - 1].punct || "") : "", feat: null, clarified: how }));
    const words = [...old.slice(0, u.from).map(strip), ...repl, ...old.slice(u.to + 1).map(strip)];
    words.forEach((w, i) => (w.i = i));
    const keepIssues = a.A.issues.filter(i => i.id.startsWith("intel-"));
    const handled = a.A.unclear.filter(x => x !== u && x.handled).map(x => x.before);
    a.A = AN.analyse({ words, display: a.A.display, source: a.A.source }, { frames: a.raw && a.raw.frames, caseData: C(), question: q });
    a.A.issues.unshift(...keepIssues);
    a.A.unclear.forEach(x => { if (handled.includes(x.before)) x.handled = true; });
    if (how === "repeated") a.clarifications.push({ u: snap(u, a), heard: newWords.map(w => w.text).join(" "), outcome: "repeated" });
    afterAnswer(q, a);
  }
  const strip = w => { const o = { ...w }; delete o.prominent; delete o.unclear; delete o.i; return o; };

  /* ---------- practice feedback ---------- */
  async function renderFeedback(q, a) {
    const A = a.A;
    if (!A.aiDone) {
      $("stage").innerHTML = `<p><span class="spinner"></span>InsightMate is preparing your feedback…</p>`;
      const ai = await CO.aiFeedback(A, S.mode); CO.merge(A, ai); A.aiDone = true;
      if (Q() !== q || S.step !== "viva") return;
    }
    a.focus = a.focus || 0;
    const issue = A.issues[a.focus];
    $("stage").innerHTML = `
      <div class="bubble coach">${AVATAR}<div class="grow"><div class="who">InsightMate</div>
        <div>${esc(A.ai && A.ai.overall ? A.ai.overall : overallLine(A))}</div></div></div>
      <h3>What I heard</h3>
      <div class="tx">${AN.annotate(A, { highlight: issue ? issue.wordIdx : [] })}</div>
      ${legend()}
      ${metricsLine(A)}
      ${issue ? `<h3>Focus ${a.focus + 1} of ${A.issues.length}</h3><div id="iss"></div>` : `<div class="notice ok" style="margin-top:14px">No priority issues found in this answer — well done. Keep your thought groups and key-term stress like this.</div>`}
      ${A.issues.length > 1 ? `<details class="more"><summary>Everything I noticed (${A.issues.length})</summary><ul>${A.issues.map((i, k) => `<li>${k === a.focus ? "<b>" : ""}<a href="#" data-f="${k}">${esc(i.title)}</a>${k === a.focus ? "</b>" : ""}</li>`).join("")}</ul></details>` : ""}`;
    document.querySelectorAll("[data-f]").forEach(l => l.onclick = e => { e.preventDefault(); a.focus = +l.dataset.f; renderFeedback(q, a); });
    if (issue) issueCard($("iss"), issue, a, q, {
      onNext: a.focus < A.issues.length - 1 ? () => { a.focus++; renderFeedback(q, a); } : null
    });
  }
  function overallLine(A) {
    const m = A.metrics;
    const good = m.midPauses === 0 && m.pauses > 0 ? "Your pauses fell at sensible boundaries." : m.termsUsed ? `You used ${m.termsUsed} discipline term${m.termsUsed > 1 ? "s" : ""}.` : "Thanks — I’ve analysed your answer.";
    return `${good} Let’s work on one thing at a time.`;
  }
  const legend = () => `<div class="legend"><span><b class="pz boundary">|</b> pause at a boundary</span><span><b class="pz mid">|</b> pause inside a phrase</span><span><b style="border-bottom:3px solid var(--lime)">word</b> sounded prominent</span><span><b class="pvdemo">word</b> unclear peak vowel</span><span><span style="border-bottom:2px dotted var(--teal)">term</span> discipline term</span><span>▒▒▒ unclear</span></div>`;
  const metricsLine = A => `<p class="hint">${A.metrics.words} words · ${A.metrics.wpm} words/min · average ${A.metrics.mlr} words per thought group · ${A.metrics.boundaryPauses} boundary / ${A.metrics.midPauses} inside-phrase pauses${A.source === "demo" ? " · <b>demo data</b>" : ""}</p>`;

  /* issue card + drill (reused in the report for Exam mode) */
  function issueCard(el, issue, a, q, { onNext } = {}) {
    const d = issue.drill || {};
    const target = (d.chunks || [d.text]).map((ch, ci) => ci === 0 ? AN.prettyText(ch) : ch.replace(/\bi(?=('|\s|$))/g, "I")).map(ch => ch.split(/\s+/).map(w => (d.emphasis || []).some(e => AN.norm(e) === AN.norm(w)) ? `<span class="em">${esc(w)}</span>` : esc(w)).join(" ")).join(`<span class="sep">/</span>`);
    const rec = a.drills.filter(r => r.id === issue.id);
    el.innerHTML = `<div class="issue focus">
      <h4>${esc(issue.title)}</h4>
      <div class="ev">${issue.evidence}</div>
      ${issue.aiText ? `<div class="why">${esc(issue.aiText)}</div>` : ""}
      ${issue.impact ? `<div class="why"><b>Why it matters:</b> ${esc(issue.impact)}</div>` : ""}
      <div class="row no-print">${a.raw && a.raw.samples && issue.spans && issue.spans.length ? `<button class="btn ghost small" data-act="mine">▶ Hear yourself</button>` : ""}
        <button class="btn ghost small" data-act="model">▶ Hear the model</button></div>
      <div class="drill">
        <div class="eyebrow">Practise</div>
        ${d.syllables ? `<div class="syl">${d.syllables.map((s, i) => i === d.stress ? `<b>${esc(s.toUpperCase())}</b>` : esc(s)).join(" · ")}</div>` : ""}
        ${d.kind === "peakvowel" ? `<p style="margin:0 0 6px"><b>Peak vowel:</b> <span class="pill lime">/${esc(d.vowel)}/</span> in <b>${esc(d.target)}</b>${d.heard ? ` <span class="hint">(you were closer to /${esc(d.heard)}/)</span>` : ""}</p>` : ""}
        <div class="target">${target}</div>
        <p class="hint">${drillHint(d)}</p>
        <div class="no-print">${recHTML()}</div>
        <div class="dres">${rec.length ? drillHistory(rec) : ""}</div>
      </div>
      ${onNext ? `<div class="actions no-print"><span></span><button class="btn ghost small" data-act="next">Next focus →</button></div>` : ""}
    </div>`;
    const btn = n => el.querySelector(`[data-act=${n}]`);
    if (btn("mine")) btn("mine").onclick = () => AU.playSpan(a.raw.samples, issue.spans[0][0], issue.spans[0][1]);
    btn("model").onclick = () => CO.say({ chunks: d.chunks || [d.text], emphasis: d.emphasis, wordFirst: d.kind === "stress" || d.kind === "peakvowel" ? d.target : d.wordFirst || null, demo: S.demo });
    if (btn("next")) btn("next").onclick = onNext;
    const attemptNo = () => a.drills.filter(r => r.id === issue.id).length;
    const onDrillDone = out => {
      const R = AN.analyse(out.result, { frames: out.frames, caseData: C(), question: q });
      const ev = AN.evaluateDrill(issue, R, out.frames);
      a.drills.push({ id: issue.id, title: issue.title, ok: ev.ok, notes: ev.notes, at: Date.now() });
      const list = a.drills.filter(r => r.id === issue.id);
      el.querySelector(".dres").innerHTML = drillHistory(list) + (ev.ok ? `<p class="success">Great — that’s it. ${onNext ? "Move to the next focus when ready." : ""}</p>` :
        list.length >= CFG.thresholds.maxDrillAttempts ? `<p class="hint">Good effort. Listen to the model once more, then move on — you can come back to this.</p>` : `<p class="hint">Listen to the model and try again.</p>`);
      bindDrill("Try again");
    };
    const bindDrill = label => recButton(el.querySelector(".drill"), { label, reference: d.text, demoMarkup: demoDrill(issue, attemptNo()), demoLabel: `▶ ${label} (demo)`, onDone: onDrillDone });
    bindDrill(rec.length ? "Try again" : "Try it");
  }
  function drillHint(d) {
    if (d.kind === "stress") return "Make the capitalised syllable longer, louder and higher. Say the word, then the phrase.";
    if (d.kind === "accuracy") return "Listen to the model, then say it slowly and clearly. Speed comes later.";
    if (d.kind === "groups") return "Pause briefly at each “/”. Keep the words between the slashes together, with no pause.";
    if (d.kind === "peakvowel") return "Say the word twice on its own, holding the peak vowel a little longer. Then say the phrase with that word as the high point.";
    if (d.kind === "prominence") return "Make the underlined word stand out: higher pitch, a little longer and louder.";
    return "Listen to the model, then say the sentence.";
  }
  const drillHistory = list => `<ol class="result-notes">${list.map(r => `<li>${r.ok ? "✅" : "🔁"} ${r.notes.join(" ")}</li>`).join("")}</ol>`;

  function demoDrill(issue, attempt) {
    const d = issue.drill || {}; const good = attempt >= 1;
    const words = (d.chunks || [d.text]).map(ch => ch.split(/\s+/).map(w => (d.emphasis || []).some(e => AN.norm(e) === AN.norm(w)) ? "^" + w : w).join(" "));
    if (d.kind === "peakvowel" && d.target) {
      const mark = good ? `%${d.vowel}` : `%${d.vowel}>${d.heard || "ə"}`;
      for (let k = 0; k < words.length; k++) words[k] = words[k].replace(new RegExp(`(\\^?${d.target})(?=[\\s,.;:?!]|$)`, "i"), `$1${mark}`);
    }
    let m = words.join(" | ");
    if (!good) {
      if (d.kind === "stress" && d.target) m = m.replace(new RegExp(`\\b(${d.target})\\b`, "i"), `$1@${(d.stress + 1) % d.syllables.length}`);
      if (d.kind === "groups" && d.bindPair) m = m.replace(`${d.bindPair[0]} ${d.bindPair[1]}`, `${d.bindPair[0]} | ${d.bindPair[1]}`);
      if (d.kind === "groups" && !d.bindPair) m = words.join(" ");
      if (d.kind === "prominence") m = "~ " + words.join(" ").replace(/\^/g, "");
    }
    return m;
  }

  /* ================= REVIEW (self-check + rubric) ================= */
  function renderReview() {
    const c = C();
    const all = c.questions.map(q => S.answers[q.id] && S.answers[q.id].A).filter(Boolean);
    const sug = all.length ? AN.suggestRubric(all) : {};
    app.innerHTML = stepsBar() + `
    <div class="card">
      <div class="eyebrow">Step 1 · Content</div>
      <h2>What did you cover?</h2>
      <p class="lede">InsightMate focuses on how you speak. Check the clinical content yourself: tick a point only if you clearly said it.</p>
      ${c.questions.map((q, i) => { const a = S.answers[q.id]; const cov = S.covered[q.id] || []; return `
        <div class="qblock"><b>Q${i + 1}. ${esc(q.prompt)}</b>
          <div class="tx" style="margin:8px 0">${a && a.A ? AN.annotate(a.A) : "<i>Not answered</i>"}</div>
          ${q.keyPoints.map((k, j) => `<label class="check"><input type="checkbox" data-q="${q.id}" data-k="${j}" ${cov.includes(j) ? "checked" : ""}><span>${esc(k)}</span></label>`).join("")}
        </div>`; }).join("")}
    </div>
    <div class="card">
      <div class="eyebrow">Step 2 · Oral proficiency</div>
      <h2>${esc(RUBRIC.title)}</h2>
      <p class="lede">A dashed outline shows InsightMate’s suggestion from what it measured. Choose the level you think fits — you can disagree.</p>
      <div class="rubric-wrap"><table class="rubric"><thead><tr><th>Criterion</th>${RUBRIC.levels.map(l => `<th>${esc(l.label)} (${l.points})</th>`).join("")}</tr></thead><tbody id="rb"></tbody></table></div>
      <div class="actions"><button class="btn ghost" id="back">← Back to viva</button><button class="btn lime" id="go">See my report →</button></div>
    </div>`;
    const paint = () => {
      $("rb").innerHTML = RUBRIC.criteria.map(cr => `<tr><td class="crit">${esc(cr.name)}<small>${esc(cr.basis)}</small></td>
        ${cr.descriptors.map((d, li) => `<td><button class="lvl ${S.rubricSel[cr.id] === li ? "sel" : ""} ${sug[cr.id] === li && S.rubricSel[cr.id] === undefined ? "sug" : ""}" data-c="${cr.id}" data-l="${li}"><span class="sr">${esc(RUBRIC.levels[li].label)}: </span>${esc(d)}</button></td>`).join("")}</tr>`).join("");
      document.querySelectorAll(".lvl").forEach(b => b.onclick = () => { S.rubricSel[b.dataset.c] = +b.dataset.l; paint(); });
    };
    paint();
    document.querySelectorAll("input[data-q]").forEach(cb => cb.onchange = () => {
      const k = +cb.dataset.k, cur = S.covered[cb.dataset.q] || [];
      S.covered[cb.dataset.q] = cb.checked ? [...new Set([...cur, k])] : cur.filter(x => x !== k);
    });
    $("back").onclick = () => { S.qi = c.questions.length - 1; go("viva"); };
    $("go").onclick = () => { RUBRIC.criteria.forEach(cr => { if (S.rubricSel[cr.id] === undefined && sug[cr.id] !== undefined) S.rubricSel[cr.id] = sug[cr.id]; }); S.sug = sug; go("report"); };
  }

  /* ================= REPORT ================= */
  async function renderReport() {
    const c = C(), max = RUBRIC.levels[RUBRIC.levels.length - 1].points;
    const answered = c.questions.filter(q => S.answers[q.id] && S.answers[q.id].A);
    // Exam mode: fetch AI feedback now (it was not shown during the viva)
    if (answered.some(q => !S.answers[q.id].A.aiDone)) {
      app.innerHTML = stepsBar() + `<div class="card"><p><span class="spinner"></span>Preparing your report…</p></div>`;
      for (const q of answered) { const A = S.answers[q.id].A; if (!A.aiDone) { CO.merge(A, await CO.aiFeedback(A, S.mode)); A.aiDone = true; } }
      if (S.step !== "report") return;
    }
    const rows = RUBRIC.criteria.filter(cr => S.rubricSel[cr.id] !== undefined).map(cr => ({ cr, li: S.rubricSel[cr.id], lv: RUBRIC.levels[S.rubricSel[cr.id]] }));
    const total = rows.reduce((s, r) => s + r.lv.points, 0), outOf = max * (rows.length || 1), pct = Math.round(total / outOf * 100);
    const date = new Date().toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric" });
    const keyCov = c.questions.reduce((s, q) => s + (S.covered[q.id] || []).length, 0), keyAll = c.questions.reduce((s, q) => s + q.keyPoints.length, 0);
    // aggregate Nation profile
    const nat = {}; answered.forEach(q => Object.entries(S.answers[q.id].A.nation).forEach(([k, v]) => (nat[k] = nat[k] || []).push(...v.map(x => ({ ...x, q: c.questions.indexOf(q) + 1 })))));
    const clar = answered.flatMap(q => S.answers[q.id].clarifications.map(x => ({ ...x, q: c.questions.indexOf(q) + 1 })));
    const sorted = [...rows].sort((a, b) => a.lv.points - b.lv.points);

    app.innerHTML = stepsBar() + `
    <div class="card">
      <div class="eyebrow">InsightMate report · ${esc(date)} · ${S.mode === "exam" ? "Exam mode" : "Practice mode"}${S.demo ? " · DEMO DATA" : ""}</div>
      <h1>${esc(c.title)}</h1>
      <p class="lede">${S.name ? esc(S.name) + " · " : ""}Oral proficiency, self-confirmed against the ${esc(RUBRIC.title)}</p>
      <div class="score-hero">
        <div class="score-ring" style="background:conic-gradient(var(--green) ${pct * 3.6}deg, var(--line) 0)"><div style="background:#fff;width:92px;height:92px;border-radius:50%;display:grid;place-items:center">${pct}%</div></div>
        <div><div style="font-size:22px;font-weight:800">${total} / ${outOf}</div><div class="hint">Clinical key points (self-checked): ${keyCov} of ${keyAll}</div></div>
      </div>
      <h3>By criterion</h3>
      <div class="bars">${rows.map(r => `<div class="bar-row"><span><b>${esc(r.cr.name)}</b><br><span class="hint">${esc(r.lv.label)}${S.sug && S.sug[r.cr.id] !== undefined && S.sug[r.cr.id] !== r.li ? ` (InsightMate suggested ${esc(RUBRIC.levels[S.sug[r.cr.id]].label)})` : ""}</span></span><div class="bar"><i style="width:${r.lv.points / max * 100}%"></i></div><b>${r.lv.points}/${max}</b></div>`).join("")}</div>
      ${sorted.length ? `<p style="margin-top:16px"><b>Priority to develop:</b> ${esc(sorted[0].cr.name)}. Next level: <i>${esc(sorted[0].cr.descriptors[Math.min(sorted[0].li + 1, RUBRIC.levels.length - 1)])}</i></p>` : ""}
    </div>

    <div class="card">
      <h2>Speech measures</h2>
      <table class="grid"><thead><tr><th>Q</th><th>Listener</th><th>Words/min</th><th>Words per group</th><th>Boundary pauses</th><th>Inside-phrase pauses</th><th>Flat groups</th><th>Unclear words</th><th>Terms used</th></tr></thead>
      <tbody>${answered.map(q => { const m = S.answers[q.id].A.metrics; return `<tr><td>Q${c.questions.indexOf(q) + 1}</td><td>${esc(q.listener || "")}</td><td>${m.wpm}</td><td>${m.mlr}</td><td>${m.boundaryPauses}</td><td>${m.midPauses}</td><td>${m.flatGroups}</td><td>${m.unclearWords}</td><td>${m.termsUsed}</td></tr>`; }).join("")}</tbody></table>
      <p class="hint">Words per group = average words between pauses (mean length of run). Measures are automatic estimates for practice, not formal scores.</p>
    </div>

    <div class="card">
      <h2>Discipline vocabulary — Nation’s aspects of word knowledge</h2>
      <p class="lede">What your spoken answers showed for each aspect. ✓ strength · → to work on · ✦ AI coach comment · • note</p>
      <div class="nation">${NATION.map(n => `<div class="nat"><div class="g">${n.group}</div><b>${esc(n.name)}</b><span class="hint">${esc(n.q)}</span>
        ${n.id === "written" ? `<ul><li class="info">Not assessed in an oral viva.</li></ul>` : (nat[n.id] && nat[n.id].length ? `<ul>${dedupe(nat[n.id]).slice(0, 6).map(x => `<li class="${x.kind}">Q${x.q}: ${esc(x.note)}</li>`).join("")}</ul>` : `<ul><li class="info">No evidence in these answers.</li></ul>`)}</div>`).join("")}</div>
    </div>

    ${clar.length ? `<div class="card"><h2>Moments where I needed clarification</h2>
      <p class="lede">These are the points where a listener could lose your message. InsightMate asked instead of guessing.</p>
      <ul>${clar.map(x => `<li><b>Q${x.q}</b> — after “${esc(x.u.before || "(start)")}”: ${x.outcome === "repeated" ? `understood when repeated as “${esc(x.heard)}”` : x.outcome === "typed" ? `you meant “${esc(x.typed)}”${x.weak && x.weak.length ? `; hardest to recognise: ${x.weak.map(w => `“${esc(w.text)}”${w.pv ? " (peak vowel /" + esc(w.pv) + "/)" : ""}`).join(", ")}` : ""}` : "skipped"}</li>`).join("")}</ul></div>` : ""}

    <div class="card">
      <h2>Your answers and practice</h2>
      ${c.questions.map((q, i) => { const a = S.answers[q.id]; if (!a || !a.A) return `<div class="qblock"><b>Q${i + 1}.</b> <i>Not answered</i></div>`; return `
        <div class="qblock"><b>Q${i + 1}. ${esc(q.prompt)}</b>
          ${a.A.ai && a.A.ai.overall ? `<p>${esc(a.A.ai.overall)}</p>` : ""}
          <div class="tx" style="margin:8px 0">${AN.annotate(a.A)}</div>
          ${a.raw && a.raw.samples ? `<button class="btn ghost small no-print" data-play="${q.id}">▶ Play my answer</button>` : ""}
          ${a.A.issues.length ? `<h3>Focus areas</h3><ol>${a.A.issues.map(is => { const d = a.drills.filter(r => r.id === is.id); return `<li><b>${esc(is.title)}</b> — ${is.evidence}${d.length ? ` <span class="pill ${d.some(r => r.ok) ? "lime" : "amber"}">${d.some(r => r.ok) ? "practised ✓" : "practised " + d.length + "×"}</span>` : ""}</li>`; }).join("")}</ol>
            ${S.mode === "exam" ? `<div class="no-print"><button class="btn small" data-practise="${q.id}">Practise these now</button><div id="pr-${q.id}"></div></div>` : ""}` : `<p class="hint">No priority issues found.</p>`}
        </div>`; }).join("")}
      <div class="actions no-print">
        <button class="btn ghost" id="again">Try another case</button>
        <div class="row"><button class="btn ghost" id="dl">Download report (.txt)</button><button class="btn lime" id="pr">Print / save PDF</button></div>
      </div>
    </div>`;
    document.querySelectorAll("[data-play]").forEach(b => b.onclick = () => { const a = S.answers[b.dataset.play]; AU.playBlob(AU.encodeWav(a.raw.samples)); });
    document.querySelectorAll("[data-practise]").forEach(b => b.onclick = () => {
      const q = c.questions.find(x => x.id === b.dataset.practise), a = S.answers[q.id]; a.focus = a.focus || 0;
      const host = $("pr-" + q.id);
      const show = () => issueCard(host, a.A.issues[a.focus], a, q, { onNext: a.focus < a.A.issues.length - 1 ? () => { a.focus++; show(); } : null });
      show(); b.remove();
    });
    $("again").onclick = () => go("setup");
    $("pr").onclick = () => window.print();
    $("dl").onclick = () => download(c, rows, total, outOf, pct, date, nat, clar);
  }
  function dedupe(list) { const s = new Set(); return list.filter(x => { const k = x.kind + x.note; if (s.has(k)) return false; s.add(k); return true; }); }

  function download(c, rows, total, outOf, pct, date, nat, clar) {
    const L = [`InsightMate practice viva — ${c.title}`, S.name ? `Student: ${S.name}` : "", `Date: ${date}`, `Mode: ${S.mode}${S.demo ? " (DEMO DATA)" : ""}`, `Oral proficiency (self-confirmed): ${total}/${outOf} (${pct}%)`, ""];
    rows.forEach(r => L.push(`${r.cr.name}: ${r.lv.label} (${r.lv.points})`));
    L.push("", "NATION — ASPECTS OF WORD KNOWLEDGE");
    NATION.forEach(n => { const v = dedupe(nat[n.id] || []); if (v.length) { L.push(`${n.name}:`); v.forEach(x => L.push(`  [${x.kind}] Q${x.q}: ${x.note}`)); } });
    if (clar.length) { L.push("", "CLARIFICATIONS"); clar.forEach(x => L.push(`Q${x.q} after "${x.u.before}": ${x.outcome}${x.typed ? ` — meant "${x.typed}"` : ""}${x.heard ? ` — "${x.heard}"` : ""}`)); }
    c.questions.forEach((q, i) => {
      const a = S.answers[q.id]; L.push("", `Q${i + 1}. ${q.prompt}`);
      if (!a || !a.A) return L.push("(not answered)");
      L.push("Transcript (| = pause, ‖ = long pause, [?] = unclear): " + CO.transcriptForAI(a.A).replace(/\|(\d\.\d)s\|/g, (m, s) => (+s >= 1 ? "‖" : "|")));
      a.A.issues.forEach(is => L.push(`  • ${is.title}: ${is.evidence.replace(/<[^>]+>/g, "")}`));
      a.drills.forEach(d => L.push(`    practice — ${d.title}: ${d.ok ? "success" : "attempt"} — ${d.notes.join(" ").replace(/<[^>]+>/g, "")}`));
    });
    const blob = new Blob([L.filter((l, i) => l !== "" || i > 4).join("\n")], { type: "text/plain" });
    const el = document.createElement("a"); el.href = URL.createObjectURL(blob); el.download = `insightmate-${c.id}.txt`; el.click();
  }

  function render() { ({ setup: renderSetup, brief: renderBrief, viva: renderViva, review: renderReview, report: renderReport })[S.step](); }
  render();
  window.IM_STATE = S; // for debugging in the browser console
})();
