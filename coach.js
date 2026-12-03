/* =====================================================================
   InsightMate — coach: clarification wording, AI feedback (validated),
   and spoken models (Azure neural voice or browser fallback).
   ===================================================================== */
(function () {
  const CFG = window.IM_CONFIG;
  const { norm } = window.IMAnalysis;
  const xml = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }[c]));
  const strip = s => String(s).replace(/<[^>]+>/g, "");

  /* ---- clarification: describe WHERE the gap is, never WHAT it might be ---- */
  function clarifyText(u, { exam = false } = {}) {
    const lead = u.before ? `after “${u.before}”` : "at the start";
    const tail = u.after ? ` (just before “${u.after}”)` : "";
    return exam
      ? `Sorry, I didn’t catch the part ${lead}${tail}. Could you say that part again?`
      : `I didn’t catch part of that clearly — the bit ${lead}${tail}. I don’t want to guess what you said. Could you say that part again?`;
  }

  /* ---- annotated transcript for the AI: unclear words are removed, not shown ---- */
  function transcriptForAI(A) {
    const out = [];
    A.words.forEach((w, i) => {
      if (w.unclear) { if (out[out.length - 1] !== "[?]") out.push("[?]"); }
      else out.push((w.prominent ? `*${w.text}*` : w.text) + (w.punct || ""));
      const p = A.pauses.find(x => x.after === i);
      if (p) out.push(`|${p.dur.toFixed(1)}s|`);
    });
    return out.join(" ");
  }

  async function aiFeedback(A, mode) {
    if (!CFG.useAICoach || !CFG.proxyUrl || A.source === "demo") return null;
    const payload = {
      mode, case: { title: A.caseData.title, summary: A.caseData.summary },
      question: { prompt: A.question.prompt, listener: A.question.listener, register: A.register },
      transcript_annotated: transcriptForAI(A),
      measures: A.metrics,
      word_measures: A.terms.filter(o => !o.unclear).map(o => ({ word: o.form.head, expected_stress: window.IMAnalysis.stressLabel(o.form.syllables, o.form.stress),
        realised_stress: o.confident && o.realised != null ? window.IMAnalysis.stressLabel(o.form.syllables, o.realised) : "not measurable", accuracy: o.acc != null ? Math.round(o.acc) : null,
        is_prominent_word: !!o.word.prominent })),
      peak_vowels: A.groups.filter(g => g.peak && g.peak.acc != null).map(g => ({ thought_group: g.text, prominent_word: g.peak.word, peak_vowel: g.peak.v,
        accuracy: Math.round(g.peak.acc), heard_closer_to: g.peak.heard || null, is_target_term: !!g.peak.term })),
      rule_issues: A.issues.map(i => ({ id: i.id, type: i.type, title: i.title, evidence: strip(i.evidence) })),
      target_terms: (A.caseData.targetTerms || []).map(t => ({ term: t.term, forms: (t.forms || []).map(f => `${f.w} (${f.pos})`), parts: t.parts, plain_language: t.lay, collocations: t.collocations })),
      unclear_stretches: A.unclear.length
    };
    try {
      const r = await window.IMServices.Proxy.post("/coach", { messages: [
        { role: "system", content: window.IM_COACH_PROMPT },
        { role: "user", content: JSON.stringify(payload) }
      ] });
      let j = r && r.content; if (typeof j === "string") j = JSON.parse(j.replace(/^```json|```$/g, "").trim());
      return validate(j, A);
    } catch (e) { console.warn("AI coach unavailable:", e); return null; }
  }

  /* Drop anything that is not grounded in the clear transcript. */
  function validate(j, A) {
    if (!j || typeof j !== "object") return null;
    const clearText = " " + A.words.map(w => (w.unclear ? "\u0000" : norm(w.text))).join(" ") + " ";
    const out = { explanations: {}, newIssues: [], nation: {}, overall: typeof j.overall === "string" ? j.overall.slice(0, 400) : "" , priority: null };
    const ids = new Set(A.issues.map(i => i.id));
    Object.entries(j.explanations || {}).forEach(([k, v]) => { if (ids.has(k) && typeof v === "string") out.explanations[k] = v.slice(0, 500); });
    (Array.isArray(j.new_issues) ? j.new_issues : []).slice(0, 3).forEach((n, k) => {
      if (!n || typeof n.quote !== "string" || typeof n.model_sentence !== "string") return;
      const q = norm(n.quote); if (!q || !clearText.includes(" " + q + " ")) return;           // must be a real, clear quote
      if (n.model_sentence.split(/\s+/).length > 25) return;
      const emph = n.emphasis_word && norm(n.model_sentence).split(" ").includes(norm(n.emphasis_word)) ? n.emphasis_word : null;
      const id = "ai-" + (k + 1);
      out.newIssues.push({ id, type: "ai", aspects: [n.aspect].filter(Boolean), rubric: ["constr"].includes(n.aspect) ? "register" : n.aspect === "prominence" ? "prominence" : "vocab",
        severity: ({ prominence: 1.95, gram: 2.55, parts: 2.55, formMean: 2.65, concept: 2.65, assoc: 2.65, colloc: 2.65, constr: 2.75 })[n.aspect] || 2.8, title: "Language focus: " + (window.IM_NATION.find(x => x.id === n.aspect)?.name || n.aspect || "vocabulary"),
        evidence: `You said “${n.quote}”.`, aiText: String(n.comment || "").slice(0, 400), impact: "",
        spans: [], wordIdx: [],
        drill: { kind: emph ? "prominence" : "say", text: n.model_sentence, chunks: [n.model_sentence], emphasis: emph ? [emph] : [] } });
    });
    Object.entries(j.nation || {}).forEach(([k, v]) => { if (typeof v === "string" && v.trim()) out.nation[k] = v.slice(0, 300); });
    const allIds = new Set([...ids, ...out.newIssues.map(i => i.id)]);
    if (allIds.has(j.priority_issue_id)) out.priority = j.priority_issue_id;
    return out;
  }

  /* Merge validated AI output into the rule-based analysis. */
  function merge(A, ai) {
    if (!ai) return A;
    A.ai = ai;
    A.issues.forEach(i => { if (ai.explanations[i.id]) i.aiText = ai.explanations[i.id]; });
    A.issues.push(...ai.newIssues);
    if (ai.priority) { const k = A.issues.findIndex(i => i.id === ai.priority); if (k > 0) A.issues.unshift(A.issues.splice(k, 1)[0]); }
    Object.entries(ai.nation).forEach(([k, v]) => (A.nation[k] = A.nation[k] || []).push({ kind: "ai", note: v }));
    return A;
  }

  /* ---- spoken models ---- */
  function ssml(chunks, emphasis, voice, { slow = true, wordFirst = null } = {}) {
    const em = new Set((emphasis || []).map(norm));
    const body = chunks.map(c => c.split(/\s+/).map(w => em.has(norm(w)) ? `<prosody pitch="+15%" volume="+20%" rate="-15%">${xml(w)}</prosody>` : xml(w)).join(" ")).join(`<break time="450ms"/>`);
    const first = wordFirst ? `${xml(wordFirst)}<break time="700ms"/>${xml(wordFirst)}<break time="900ms"/>` : "";
    return `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${CFG.modelLocale}"><voice name="${voice}"><prosody rate="${slow ? "-8%" : "0%"}">${first}${body}</prosody></voice></speak>`;
  }

  async function say({ chunks, emphasis = [], voice = CFG.coachVoice, wordFirst = null, demo = false }) {
    if (!demo && CFG.proxyUrl) {
      try { return await window.IMServices.Azure.speak(ssml(chunks, emphasis, voice, { wordFirst })); }
      catch (e) {
        try { return await window.IMServices.Azure.speak(ssml(chunks, [], voice, { wordFirst })); } catch (e2) { console.warn("Azure TTS failed, using browser voice", e2); }
      }
    }
    const list = []; if (wordFirst) list.push({ text: wordFirst, pauseAfter: 600 }, { text: wordFirst, pauseAfter: 800 });
    chunks.forEach(c => list.push({ text: c, pauseAfter: 420 }));
    return window.IMServices.browserSpeak(list);
  }

  window.IMCoach = { clarifyText, aiFeedback, merge, say, transcriptForAI };
})();
