/* =====================================================================
   InsightMate — analysis engine (rule-based, evidence only)
   Turns recognised words + acoustic measures into:
     • pauses (boundary vs inside-phrase), thought groups, prominence
     • word-stress realisation on discipline terms
     • unclear stretches that must be CLARIFIED (never guessed)
     • Nation-aspect vocabulary observations
     • a prioritised list of issues, each with a practice drill
   ===================================================================== */
(function () {
  const T = () => window.IM_CONFIG.thresholds;
  const FW = () => window.IM_FUNCTION_WORDS;
  const BIND = () => window.IM_BINDING_WORDS;
  const CONJ = new Set(["and", "but", "because", "so", "which", "who", "then", "or", "if", "when", "while", "although", "since", "until"]);
  const VOWEL = /[aeiouæɑɒɔəɛɜɪʊʌɐɘɵyøœ]/;
  const BE = new Set(["is", "was", "are", "were", "he's", "she's", "looks", "seems", "appears", "became", "becoming", "being", "remains", "is", "be"]);
  const HAVE = new Set(["has", "have", "had", "with", "having"]);

  const norm = s => String(s).toLowerCase().replace(/[^a-z0-9'\- ]/g, "").replace(/-/g, " ").trim();
  const mean = a => a.reduce((s, v) => s + v, 0) / (a.length || 1);
  const sd = a => { const m = mean(a); return Math.sqrt(mean(a.map(v => (v - m) ** 2))) || 1; };
  const z = (v, a) => (v - mean(a)) / sd(a);
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  const isUnclear = w => (w.conf != null && w.conf < T().unclearConfidence) || (w.acc != null && w.acc < T().unclearAccuracy);
  const stressLabel = (syl, k) => syl.map((s, i) => (i === k ? s.toUpperCase() : s)).join("·");

  /* ---------- term forms ---------- */
  function termForms(caseData) {
    const out = [];
    (caseData.targetTerms || []).forEach(t => {
      const head = t.headWord || t.term;
      out.push({ term: t, words: norm(t.term).split(" "), head, syllables: t.syllables, stress: t.stress, pos: t.pos, base: true });
      (t.forms || []).forEach(f => out.push({ term: t, words: norm(f.w).split(" "), head: f.w, syllables: f.syllables, stress: f.stress, pos: f.pos, base: false }));
    });
    return out;
  }
  function findSeq(tokens, seq, from = 0) {
    const hits = [];
    for (let i = from; i <= tokens.length - seq.length; i++) {
      let ok = true;
      for (let k = 0; k < seq.length; k++) {
        const a = tokens[i + k], b = seq[k];
        if (!(a === b || a === b + "s" || a === b + "es")) { ok = false; break; }
      }
      if (ok) hits.push(i);
    }
    return hits;
  }

  /* ---------- syllable-level stress realisation ---------- */
  function syllableSpans(w, n) {
    if (w.syl && w.syl.length === n) return { spans: w.syl.map(s => [s.start, s.end]), basis: "syllables" };
    if (w.ph && w.ph.length) {
      const nuclei = []; w.ph.forEach((p, i) => { if (VOWEL.test(p.p || "")) nuclei.push(i); });
      // merge adjacent vowel phonemes (diphthongs written as two symbols)
      const merged = nuclei.filter((v, i) => i === 0 || v !== nuclei[i - 1] + 1);
      if (merged.length === n) {
        const spans = merged.map((idx, k) => {
          const s = k === 0 ? w.start : w.ph[Math.max(0, idx - 1)].start;
          const e = k === n - 1 ? w.end : w.ph[Math.max(0, merged[k + 1] - 1)].start;
          return [s, e];
        });
        return { spans, basis: "phonemes" };
      }
    }
    const d = (w.end - w.start) / n;
    return { spans: Array.from({ length: n }, (_, k) => [w.start + k * d, w.start + (k + 1) * d]), basis: "equal-split" };
  }

  function realisedStress(w, form, frames) {
    const n = form.syllables.length;
    if (w.demoStress !== undefined) return { idx: w.demoStress, confident: true, basis: "demo" };
    if (!frames) return { idx: form.stress, confident: true, basis: "demo" };
    const { spans, basis } = syllableSpans(w, n);
    if (basis === "equal-split") return { idx: null, confident: false, basis };
    const f = spans.map(([s, e]) => window.IMAudio.spanFeatures(frames, s, e) || { dur: e - s, dbPeak: -100, f0max: null });
    const f0s = f.map(x => x.f0max ?? mean(f.filter(y => y.f0max != null).map(y => y.f0max)) ?? 0);
    const dbs = f.map(x => x.dbPeak), durs = f.map(x => x.dur);
    const scores = f.map((_, i) => z(f0s[i], f0s) + z(dbs[i], dbs) + 0.8 * z(durs[i], durs));
    const order = scores.map((s, i) => [s, i]).sort((a, b) => b[0] - a[0]);
    const margin = order.length > 1 ? order[0][0] - order[1][0] : 9;
    return { idx: order[0][1], confident: margin >= 0.6, basis, scores };
  }

  /* ---------- peak vowel ----------
     The ONLY segmental feature InsightMate gives feedback on: the vowel of the stressed
     syllable in the prominent word (nucleus) of a thought group. Returns null when it
     cannot be measured reliably — in that case nothing is said about it. */
  function peakVowel(w, frames, stressIdx = null, nSyl = null) {
    if (!w) return null;
    if (w.demoVowel) return { ...w.demoVowel, basis: "demo" };
    if (!w.ph || !w.ph.length) return null;
    let span = null;
    if (nSyl && stressIdx != null) {
      const ss = syllableSpans(w, nSyl);
      if (ss.basis === "equal-split") return null;
      span = ss.spans[stressIdx];
    } else {
      const nuclei = []; w.ph.forEach((p, i) => { if (VOWEL.test(p.p || "")) nuclei.push(i); });
      const merged = nuclei.filter((v, i) => i === 0 || v !== nuclei[i - 1] + 1);
      if (!merged.length) return null;
      if (merged.length === 1) span = [w.start, w.end];
      else {
        if (!frames) return null;
        const ss = syllableSpans(w, merged.length);
        const f = ss.spans.map(([a, b]) => window.IMAudio.spanFeatures(frames, a, b) || { dur: b - a, dbPeak: -100, f0max: null });
        const f0s = f.map(x => x.f0max ?? 0), dbs = f.map(x => x.dbPeak), durs = f.map(x => x.dur);
        const sc = f.map((_, i) => z(f0s[i], f0s) + z(dbs[i], dbs) + 0.8 * z(durs[i], durs));
        const ord = sc.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0]);
        if (ord[0][0] - ord[1][0] < 0.6) return null; // stressed syllable not clear → don't judge
        span = ss.spans[ord[0][1]]; stressIdx = ord[0][1];
      }
    }
    const vs = w.ph.filter(p => VOWEL.test(p.p || "") && p.end > span[0] + 0.005 && p.start < span[1] - 0.005);
    if (!vs.length || vs.every(p => p.acc == null)) return null;
    const v = vs.length > 1 && vs[1].start - vs[0].end < 0.02 ? { p: vs[0].p + vs[1].p, acc: Math.min(vs[0].acc ?? 100, vs[1].acc ?? 100), heard: vs[0].heard } : vs[0];
    const heard = v.heard && v.heard[0] && v.heard[0] !== v.p ? v.heard[0] : null;
    return { v: v.p, acc: v.acc, heard, syl: stressIdx, basis: "measured" };
  }

  /* ---------- main analysis ---------- */
  function analyse(result, { frames, caseData, question }) {
    const th = T();
    const words = result.words.map(w => ({ ...w }));
    words.forEach(w => { w.feat = w.feat || (frames ? window.IMAudio.spanFeatures(frames, w.start, w.end) : null); w.unclear = isUnclear(w); });
    const tokens = words.map(w => norm(w.text));
    const forms = termForms(caseData);

    /* bound phrases: multiword terms, collocations, lay phrases (a pause inside these splits meaning) */
    const bound = [];
    (caseData.targetTerms || []).forEach(t => {
      [t.term, ...(t.collocations || []), ...(t.lay || [])].forEach(p => {
        const seq = norm(p).split(" "); if (seq.length < 2) return;
        findSeq(tokens, seq).forEach(i => bound.push({ from: i, to: i + seq.length - 1, phrase: p }));
      });
    });

    /* pauses */
    const pauses = [];
    for (let i = 1; i < words.length; i++) {
      const gap = words[i].start - words[i - 1].end;
      if (gap < th.pauseSec) continue;
      const prev = words[i - 1], next = words[i];
      const inBound = bound.find(b => b.from <= i - 1 && b.to >= i);
      let kind = "boundary", why = "";
      if (inBound) { kind = "mid"; why = `inside the phrase “${inBound.phrase}”`; }
      else if (BIND().has(norm(prev.text)) && !prev.punct) { kind = "mid"; why = `after “${prev.text}”, which belongs with the next word`; }
      if (kind === "boundary" && !prev.punct && !CONJ.has(norm(next.text)) && gap >= th.longPauseSec) { kind = "hesitation"; why = "a long silence mid-sentence"; }
      pauses.push({ after: i - 1, dur: gap, kind, why });
    }

    /* thought groups as produced (split at pauses) */
    const groups = []; let cur = [];
    words.forEach((w, i) => {
      if (i > 0 && pauses.find(p => p.after === i - 1)) { groups.push(cur); cur = []; }
      cur.push(i);
    });
    if (cur.length) groups.push(cur);
    const G = groups.map((idx, gi) => {
      const ws = idx.map(i => words[i]);
      const g = { gi, idx, start: ws[0].start, end: ws[ws.length - 1].end, text: ws.map(w => w.text).join(" "), nucleus: null, flat: false, long: false };
      g.long = idx.length > th.longGroupWords || (g.end - g.start) > th.longGroupSec;
      const content = idx.filter(i => !FW().has(norm(words[i].text)) && words[i].feat && !words[i].unclear);
      if (content.length >= 2) {
        const f0 = content.map(i => words[i].feat.f0max).filter(v => v != null);
        const db = content.map(i => words[i].feat.dbPeak);
        const f0range = f0.length >= 2 ? Math.max(...f0) - Math.min(...f0) : null;
        const dbrange = Math.max(...db) - Math.min(...db);
        if (content.length >= 3 && (f0range == null || f0range < th.flatSemitones) && dbrange < th.flatDb) g.flat = true;
        const f0all = content.map(i => words[i].feat.f0max ?? mean(f0));
        const durs = content.map(i => words[i].feat.dur / Math.max(1, (words[i].text.match(/[aeiouy]+/g) || []).length));
        const sc = content.map((i, k) => z(f0all[k], f0all) + z(db[k], db) + 0.5 * z(durs[k], durs));
        const ord = sc.map((s, k) => [s, content[k]]).sort((a, b) => b[0] - a[0]);
        if (!g.flat && ord[0][0] >= 1.0 && (ord.length < 2 || ord[0][0] - ord[1][0] >= 0.4)) { g.nucleus = ord[0][1]; words[ord[0][1]].prominent = true; }
      }
      return g;
    });

    /* unclear stretches → clarification, never interpretation */
    const unclear = [];
    words.forEach((w, i) => {
      if (!w.unclear) return;
      const last = unclear[unclear.length - 1];
      if (last && i - last.to <= 2) last.to = i; else unclear.push({ from: i, to: i });
    });
    unclear.forEach(u => {
      const bw = []; for (let k = u.from - 1; k >= 0 && bw.length < 3; k--) { if (words[k].punct && bw.length) break; bw.unshift(words[k].text); if (words[k].punct) break; }
      const aw = []; for (let k = u.to + 1; k < words.length && aw.length < 3; k++) { aw.push(words[k].text); if (words[k].punct) break; }
      if (u.from > 0 && words[u.from - 1].punct) bw.length = 0;
      u.before = bw.join(" "); u.after = aw.join(" ");
      u.start = words[Math.max(0, u.from - 1)].start; u.end = words[Math.min(words.length - 1, u.to + 1)].end;
    });

    /* discipline terms: occurrences, stress, accuracy */
    const terms = [];
    forms.forEach(f => {
      findSeq(tokens, f.words).forEach(i => {
        const headPos = f.words.length > 1 ? i + f.words.indexOf(norm(f.head)) : i;
        const w = words[Math.max(i, headPos)];
        if (!w || w.unclear) { terms.push({ form: f, at: i, unclear: true }); return; }
        const rs = realisedStress(w, f, frames);
        terms.push({ form: f, at: i, wi: w.i ?? headPos, word: w, expected: f.stress, realised: rs.idx, confident: rs.confident, basis: rs.basis,
          acc: w.acc, stressOk: rs.idx === f.stress });
      });
    });

    /* peak vowel of each thought group's prominent word */
    G.forEach(g => {
      if (g.nucleus == null) return;
      const w = words[g.nucleus];
      const term = terms.find(o => o.wi === g.nucleus && !o.unclear);
      const pv = term ? peakVowel(w, frames, term.form.stress, term.form.syllables.length) : peakVowel(w, frames);
      if (pv) { g.peak = { ...pv, wi: g.nucleus, word: w.text, term: term || null }; w.peakVowel = g.peak; }
    });

    /* vocabulary in use (Nation) */
    const text = " " + tokens.join(" ") + " ";
    const layUsed = [];
    (caseData.targetTerms || []).forEach(t => (t.lay || []).forEach(p => {
      const seq = norm(p).split(" ");
      findSeq(tokens, seq).forEach(i => layUsed.push({ term: t, phrase: p, at: i, to: i + seq.length - 1 }));
    }));
    const gram = [];
    terms.forEach(o => {
      if (o.unclear) return;
      const prev = norm(words[o.at - 1]?.text || "");
      const adj = (o.form.term.forms || []).find(f => f.pos === "adjective");
      if (o.form.pos === "noun" && o.form.words.length === 1 && adj && BE.has(prev))
        gram.push({ o, prev, fix: `${prev} ${adj.w}`, alt: `has ${o.form.term.term}`, msg: `“${prev} ${o.form.words[0]}” uses the noun after “${prev}”. Use the adjective: “${prev} ${adj.w}” (or “has ${o.form.term.term}”).` });
      if (o.form.pos === "adjective" && HAVE.has(prev))
        gram.push({ o, prev, fix: `${prev} ${o.form.term.term}`, msg: `“${prev} ${o.form.words[0]}” needs the noun after “${prev}”: “${prev} ${o.form.term.term}” (or “is ${o.form.words[0]}”).` });
    });
    const register = question.register || "clinical";
    const jargon = [];
    if (register === "lay") {
      terms.filter(o => !o.unclear && !["blood pressure", "urine output", "insulin"].includes(o.form.term.term)).forEach(o => {
        const after = tokens.slice(o.at, o.at + 12).join(" ");
        const explained = /which means|that means|meaning|in other words|this means/.test(after) || (o.form.term.lay || []).some(l => after.includes(norm(l)));
        if (!explained) jargon.push(o);
      });
    }
    const colloc = [];
    (caseData.targetTerms || []).forEach(t => (t.collocations || []).forEach(c => {
      const seq = norm(c).split(" "); if (seq.length < 2) return;
      if (findSeq(tokens, seq).length) colloc.push(c);
    }));

    /* metrics */
    const clear = words.filter(w => !w.unclear);
    const total = words.length ? words[words.length - 1].end - words[0].start : 0;
    const pauseTime = pauses.reduce((s, p) => s + p.dur, 0);
    const metrics = {
      words: words.length, durationSec: +total.toFixed(1),
      wpm: total ? Math.round(words.length / total * 60) : 0,
      articulationWpm: total - pauseTime > 0 ? Math.round(words.length / (total - pauseTime) * 60) : 0,
      mlr: groups.length ? +(words.length / groups.length).toFixed(1) : 0,
      pauses: pauses.length, midPauses: pauses.filter(p => p.kind !== "boundary").length,
      boundaryPauses: pauses.filter(p => p.kind === "boundary").length,
      meanPause: pauses.length ? +(pauseTime / pauses.length).toFixed(2) : 0,
      longGroups: G.filter(g => g.long).length, flatGroups: G.filter(g => g.flat).length,
      unclearWords: words.filter(w => w.unclear).length, clearPct: words.length ? Math.round(clear.length / words.length * 100) : 100,
      termsUsed: [...new Set(terms.filter(o => !o.unclear).map(o => o.form.term.term))].length
    };

    const A = { words, pauses, groups: G, unclear, terms, layUsed, gram, jargon, colloc, metrics, register, question, caseData, source: result.source, display: result.display };
    A.issues = buildIssues(A);
    A.nation = buildNation(A);
    return A;
  }

  /* ---------- drills ---------- */
  const BE_SPLIT = new Set(["is", "are", "was", "were", "has", "have", "had", "will", "would", "can", "could", "should", "might", "may", "must"]);
  function chunk(wordsArr, avoidSplitAfter = new Set()) {
    // propose thought groups: break after punctuation, before conjunctions, or between a longer subject and its verb
    const out = []; let c = [];
    wordsArr.forEach((w, k) => {
      const next = wordsArr[k + 1];
      c.push(w.text + (w.punct && /[,;:]/.test(w.punct) ? "" : ""));
      const nx = next ? norm(next.text) : "";
      const breakHere = next && c.length >= 3 && !avoidSplitAfter.has(k) && !BIND().has(norm(w.text)) &&
        (w.punct || CONJ.has(nx) || (BE_SPLIT.has(nx) && c.length >= 3 && !FW().has(norm(w.text))) || c.length >= 10);
      if (breakHere) { out.push(c.join(" ")); c = []; }
    });
    if (c.length) out.push(c.join(" "));
    return out;
  }
  /* the clause around word index i: from the previous punctuation to the next, trimmed to ≤ 12 words */
  function clauseAround(W, i, j = i + 1) {
    let a = i; while (a > 0 && !W[a - 1].punct) a--;
    let b = j; while (b < W.length - 1 && !W[b].punct) b++;
    if (b - a + 1 > 12) { for (let k = j + 1; k <= b; k++) if (CONJ.has(norm(W[k].text))) { b = k - 1; break; } }
    if (b - a + 1 > 12) { for (let k = i; k > a; k--) if (CONJ.has(norm(W[k].text))) { a = k; break; } }
    if (b - a + 1 > 12) { a = Math.max(a, i - 5); b = Math.min(b, j + 6); }
    return [a, b];
  }

  function modelFor(term, formWord, pos) {
    if (term.model && norm(term.model).split(" ").some(w => w === norm(formWord) || w === norm(formWord) + "s")) return term.model;
    if (term.model && norm(formWord).includes(" ") && norm(term.model).includes(norm(formWord))) return term.model;
    return pos === "adjective" ? `The patient is ${formWord}.` : pos === "verb" ? `I need to ${formWord}.` : `The patient has ${formWord}.`;
  }
  function sentenceFor(term, formWord, pos) {
    if (term.model && norm(term.model).split(" ").includes(norm(formWord))) return term.model;
    const coll = (term.collocations || []).find(c => norm(c).includes(norm(formWord)));
    if (pos === "adjective") return `The patient is ${formWord}.`;
    if (pos === "verb") return coll ? `I need to ${coll}.` : `I need to ${formWord}.`;
    return coll && coll.split(" ").length > 1 ? `I am concerned about ${coll.startsWith("signs") ? coll : "signs of " + formWord}.` : `I am concerned about ${formWord}.`;
  }

  function buildIssues(A) {
    const issues = []; const W = A.words; const th = T();
    const groupOf = i => A.groups.find(g => g.idx.includes(i));

    // 1. discipline term spoken form: word stress
    const seenStress = new Set();
    A.terms.filter(o => !o.unclear && o.confident && !o.stressOk && o.realised != null).forEach(o => {
      const key = o.form.head; if (seenStress.has(key)) return; seenStress.add(key);
      const [ca, cb] = clauseAround(W, o.wi, o.wi);
      const hasGramErr = A.gram.some(g => g.o.wi === o.wi || g.o.at === o.at);
      const own = W.slice(ca, cb + 1).map(w => w.text).join(" ");
      const phrase = (!hasGramErr && cb - ca + 1 <= 9 && !W.slice(ca, cb + 1).some(w => w.unclear)) ? own : modelFor(o.form.term, o.form.head, o.form.pos);
      issues.push({ id: "stress-" + key, type: "stress", aspects: ["spoken"], rubric: "intelligibility", severity: 1,
        title: `Word stress: ${o.form.head}`,
        evidence: `Your strongest syllable was <b>${o.form.syllables[o.realised]}</b> (${stressLabel(o.form.syllables, o.realised)}). The expected stress is <b>${stressLabel(o.form.syllables, o.form.stress)}</b>.`,
        impact: "Listeners recognise words largely by their stress pattern. Misplaced stress on a key term can make a familiar word sound unfamiliar to the examiner or a colleague.",
        spans: [[W[o.wi].start, W[o.wi].end]], wordIdx: [o.wi],
        drill: { kind: "stress", target: o.form.head, syllables: o.form.syllables, stress: o.form.stress,
          steps: [o.form.head, phrase], text: phrase, chunks: [phrase], emphasis: [o.form.head] } });
    });

    // 2. sound accuracy on discipline terms = the PEAK VOWEL, only when the term is the prominent word
    const pvIssue = (g, isTerm) => {
      const pk = g.peak, w = W[pk.wi], th2 = T();
      const syls = isTerm ? pk.term.form.syllables : null, st = isTerm ? pk.term.form.stress : null;
      const where = syls ? ` in <b>${syls[st].toUpperCase()}</b> (${stressLabel(syls, st)})` : "";
      const own = g.idx.length <= 10 ? g.text : (isTerm ? modelFor(pk.term.form.term, pk.term.form.head, pk.term.form.pos) : W.slice(Math.max(g.idx[0], pk.wi - 4), Math.min(g.idx[g.idx.length - 1], pk.wi + 3) + 1).map(x => x.text).join(" "));
      return { id: (isTerm ? "termvowel-" : "peakvowel-") + w.text, type: isTerm ? "termvowel" : "peakvowel", aspects: isTerm ? ["spoken"] : [], rubric: "prominence",
        severity: isTerm ? 1.2 : 1.8,
        title: isTerm ? `Peak vowel in a key term: ${pk.term.form.head}` : `Peak vowel: “${w.text}”`,
        evidence: `In “${prettyText(g.text)}”, <b>${w.text}</b> was your prominent word — the right place for the listener’s attention. Its peak vowel /${pk.v}/${where} scored ${Math.round(pk.acc)}/100${pk.heard ? ` and sounded closer to /${pk.heard}/` : ""}.`,
        impact: "The peak vowel is the longest, loudest, highest sound in the thought group — the listener’s anchor. If it is unclear, the key word is the one most likely to be misheard.",
        spans: [[w.start, w.end]], wordIdx: [pk.wi],
        drill: { kind: "peakvowel", target: w.text, vowel: pk.v, heard: pk.heard, syllables: syls || undefined, stress: st ?? undefined, wordFirst: w.text,
          text: own, chunks: [own], emphasis: [w.text] } };
    };
    const weakPeaks = A.groups.filter(g => g.peak && g.peak.acc != null && g.peak.acc < th.peakVowelAccuracy && !W[g.peak.wi].unclear);
    const tv = weakPeaks.find(g => g.peak.term && !seenStress.has(g.peak.term.form.head));
    if (tv) issues.push(pvIssue(tv, true));
    const pvg = weakPeaks.find(g => !g.peak.term);

    // 3. peak vowel quality (non-term prominent words) — same tier as flat prominence
    if (pvg) issues.push(pvIssue(pvg, false));

    // 4. pauses inside phrases
    const mids = A.pauses.filter(p => p.kind !== "boundary");
    if (mids.length) {
      const p = mids[0];
      const [from, to] = clauseAround(W, p.after, p.after + 1);
      const seg = W.slice(from, to + 1);
      const chunks = chunk(seg, new Set([p.after - from]));
      issues.push({ id: "midpause", type: "midpause", aspects: [], rubric: "groups", severity: 2,
        title: "Pausing inside a phrase",
        evidence: `You paused for ${p.dur.toFixed(1)} s ${p.why}: “…${W[p.after].text} <span class="pz">‖</span> ${W[p.after + 1].text}…”.` + (mids.length > 1 ? ` This happened ${mids.length} times in this answer.` : ""),
        impact: "A pause tells the listener “this idea is complete”. A pause inside a phrase splits one idea into two, so the listener has to put it back together.",
        spans: [[W[p.after].start, W[p.after + 1].end]], wordIdx: [p.after, p.after + 1], bindAt: p.after - from,
        drill: { kind: "groups", text: seg.map(w => w.text).join(" "), chunks, bindPair: [W[p.after].text, W[p.after + 1].text], emphasis: [] } });
    }

    // 5. overlong thought groups
    const lg = A.groups.find(g => g.long && !g.idx.some(i => W[i].unclear));
    if (lg) {
      const seg = lg.idx.map(i => W[i]);
      const chunks = chunk(seg);
      issues.push({ id: "longgroup", type: "longgroup", aspects: [], rubric: "groups", severity: 2.2,
        title: "Breaking a long stretch into thought groups",
        evidence: `You said ${lg.idx.length} words (${(lg.end - lg.start).toFixed(1)} s) without a pause: “${lg.text}”.`,
        impact: "Listeners process speech one thought group at a time. Very long stretches without a break make it hard to tell which information is most important.",
        spans: [[lg.start, lg.end]], wordIdx: lg.idx,
        drill: { kind: "groups", text: lg.text, chunks, emphasis: [] } });
    }

    // 6. word form / grammatical function
    if (A.gram.length) {
      const g = A.gram[0];
      const adjForm = (g.o.form.term.forms || []).find(f => f.pos === "adjective");
      const target = g.o.form.pos === "noun" ? adjForm.w : g.o.form.term.term;
      const sent = g.o.form.pos === "noun" ? modelFor(g.o.form.term, adjForm.w, "adjective") : modelFor(g.o.form.term, g.o.form.term.term, "noun");
      issues.push({ id: "gram-" + g.o.form.head, type: "gram", aspects: ["gram", "parts"], rubric: "vocab", severity: 2.5,
        title: `Word form: ${g.o.form.words[0]} → ${target}`,
        evidence: g.msg, impact: "Choosing the right member of the word family (noun vs adjective) is part of knowing a discipline word. It signals professional control of the language.",
        spans: [[W[Math.max(0, g.o.at - 1)].start, W[g.o.at].end]], wordIdx: [g.o.at - 1, g.o.at],
        drill: { kind: "say", target, text: sent, chunks: [sent], emphasis: [target], syllables: (adjForm || {}).syllables, stress: (adjForm || {}).stress } });
    }

    // 7. form–meaning: everyday words where a discipline term is expected (clinical register)
    if (A.register === "clinical" && A.layUsed.length) {
      const l = A.layUsed[0];
      const adj = (l.term.forms || []).find(f => f.pos === "adjective");
      const form = adj ? adj.w : l.term.term;
      const sent = sentenceFor(l.term, form, adj ? "adjective" : l.term.pos);
      issues.push({ id: "lay-" + l.term.term, type: "formMean", aspects: ["formMean", "constr"], rubric: "vocab", severity: 2.6,
        title: `Use the discipline term: ${form}`,
        evidence: `You said “${W.slice(l.at, l.to + 1).map(w => w.text).join(" ")}”. For this listener (${A.question.listener || "a clinician"}), the expected term is <b>${form}</b>${adj ? ` (noun: ${l.term.term})` : ""}.`,
        impact: "Clinicians expect precise terms: they are shorter, unambiguous and show your clinical reasoning.",
        spans: [[W[l.at].start, W[l.to].end]], wordIdx: Array.from({ length: l.to - l.at + 1 }, (_, k) => l.at + k),
        drill: { kind: "say", target: form, text: sent, chunks: [sent], emphasis: [form], syllables: adj ? adj.syllables : l.term.syllables, stress: adj ? adj.stress : l.term.stress } });
    }

    // 8. constraints on use: unexplained jargon to a lay listener
    if (A.jargon.length) {
      const list = [...new Set(A.jargon.map(o => o.form.words.join(" ")))];
      const o = A.jargon[0]; const lay = (o.form.term.lay || [])[0] || "…";
      const sent = `${cap(o.form.words.join(" "))} — that means ${lay}.`;
      issues.push({ id: "jargon", type: "register", aspects: ["constr"], rubric: "register", severity: 2.7,
        title: "Matching your words to the listener",
        evidence: `Speaking to ${A.question.listener || "a family member"}, you used ${list.map(t => `<b>${t}</b>`).join(", ")} without explaining ${list.length > 1 ? "them" : "it"}.`,
        impact: "Family members may not know clinical terms. Pair the term with a plain explanation so they understand and can trust you.",
        spans: A.jargon.slice(0, 3).map(j => [W[j.at].start, W[j.at + j.form.words.length - 1].end]), wordIdx: A.jargon.map(j => j.at),
        drill: { kind: "say", target: o.form.head, text: sent, chunks: [cap(o.form.words.join(" ")), `that means ${lay}.`], emphasis: [], syllables: o.form.syllables, stress: o.form.stress } });
    }

    // 3b. prominence: flat groups (same tier as peak vowel quality)
    const fg = A.groups.find(g => g.flat && g.idx.length >= 4 && !g.idx.some(i => W[i].unclear));
    if (fg) {
      const termInG = A.terms.find(o => fg.idx.includes(o.wi));
      const lastContent = [...fg.idx].reverse().map(i => W[i]).find(w => !FW().has(norm(w.text)));
      const focus = termInG ? termInG.form.head : (lastContent ? lastContent.text : W[fg.idx[fg.idx.length - 1]].text);
      issues.push({ id: "flat", type: "prominence", aspects: [], rubric: "prominence", severity: 1.9,
        title: "Making key information prominent",
        evidence: `In “${fg.text}”, your pitch and loudness stayed almost level, so no word stood out as the key information.`,
        impact: "Prominence (a pitch jump, extra length and loudness) tells the listener which word matters most. Without it, everything sounds equally important — or unimportant.",
        spans: [[fg.start, fg.end]], wordIdx: fg.idx,
        drill: { kind: "prominence", text: fg.text, chunks: chunk(fg.idx.map(i => W[i])), emphasis: [focus] } });
    }

    return issues.sort((a, b) => a.severity - b.severity);
  }

  /* ---------- Nation profile ---------- */
  function buildNation(A) {
    const n = {}; const add = (k, kind, note) => (n[k] = n[k] || []).push({ kind, note });
    const used = new Map(); A.terms.filter(o => !o.unclear).forEach(o => used.set(o.form.head, o));
    used.forEach(o => {
      const lab = o.form.words.length > 1 ? o.form.words.join(" ") : o.form.head;
      if (o.confident && o.realised != null) add("spoken", o.stressOk ? "ok" : "work", `${lab}: ${o.stressOk ? "stress correct" : "stress on " + o.form.syllables[o.realised]} (${stressLabel(o.form.syllables, o.form.stress)})`);
      else add("spoken", "info", `${lab}: stress could not be measured reliably — not judged`);
      if (o.word && o.word.peakVowel && o.word.peakVowel.acc != null) add("spoken", o.word.peakVowel.acc < T().peakVowelAccuracy ? "work" : "ok", `${lab}: peak vowel /${o.word.peakVowel.v}/ ${o.word.peakVowel.acc < T().peakVowelAccuracy ? Math.round(o.word.peakVowel.acc) + "/100" : "clear"} (prominent word)`);
      add("formMean", "ok", `Used “${lab}”`);
    });
    A.gram.forEach(g => { add("gram", "work", g.msg); add("parts", "work", `Word-family choice: ${g.o.form.words[0]} vs ${(g.o.form.term.forms || [])[0]?.w || g.o.form.term.term}`); });
    A.terms.filter(o => !o.unclear && !o.form.base).forEach(o => add("parts", "ok", `Used the ${o.form.pos} form “${o.form.head}” correctly`));
    if (A.register === "clinical") A.layUsed.forEach(l => add("formMean", "work", `Everyday phrase “${l.phrase}” where “${l.term.term}” is expected`));
    A.jargon.forEach(o => add("constr", "work", `“${o.form.words.join(" ")}” not explained for a lay listener`));
    if (A.register === "lay" && !A.jargon.length && A.terms.length) add("constr", "ok", "Clinical terms were explained for the listener");
    if (A.register === "lay" && A.layUsed.length) add("constr", "ok", `Plain language used: “${A.layUsed[0].phrase}”`);
    A.colloc.forEach(c => add("colloc", "ok", `Collocation used: “${c}”`));
    A.unclear.forEach(u => add("spoken", "info", `Unclear stretch after “${u.before || "(start)"}” — clarification requested, not interpreted`));
    return n;
  }

  /* ---------- evaluate a drill attempt ---------- */
  function evaluateDrill(issue, A2, frames) {
    const d = issue.drill, W = A2.words, notes = []; let ok = true;
    if (!W.length) return { ok: false, notes: ["I didn’t hear any speech. Check your microphone and try again."] };
    const unclear = W.filter(w => w.unclear);
    if (unclear.length) { ok = false; notes.push(`Some words were unclear to me (${unclear.length}). Try once more a little more slowly.`); }
    if (d.syllables && d.target) {
      const o = A2.terms.find(t => norm(t.form.head) === norm(d.target)) ||
        (() => { const w = W.find(x => norm(x.text) === norm(d.target)); if (!w) return null;
          const rs = realisedStress(w, { syllables: d.syllables, stress: d.stress }, frames);
          return { word: w, realised: rs.idx, confident: rs.confident, stressOk: rs.idx === d.stress, acc: w.acc, form: { syllables: d.syllables, stress: d.stress, head: d.target } }; })();
      if (!o) { ok = false; notes.push(`I couldn’t find “${d.target}” in what I heard.`); }
      else {
        if (o.confident && o.realised != null) {
          if (o.stressOk) notes.push(`✓ Stress on <b>${d.syllables[d.stress].toUpperCase()}</b> — ${stressLabel(d.syllables, d.stress)}.`);
          else { ok = false; notes.push(`Your strongest syllable was still <b>${d.syllables[o.realised]}</b>. Aim for ${stressLabel(d.syllables, d.stress)}.`); }
        } else notes.push("I couldn’t measure the syllable stress reliably this time, so I won’t judge it.");
      }
    }
    if (d.kind === "peakvowel") {
      const w = W.find(x => norm(x.text) === norm(d.target));
      if (!w) { ok = false; notes.push(`I couldn’t find “${d.target}” in what I heard.`); }
      else {
        const pv = d.syllables ? peakVowel(w, frames, d.stress, d.syllables.length) : peakVowel(w, frames);
        if (!pv || pv.acc == null) notes.push("I couldn’t measure the peak vowel reliably this time, so I won’t judge it.");
        else if (pv.acc >= T().peakVowelAccuracy) notes.push(`✓ Peak vowel /${d.vowel}/ was clear (${Math.round(pv.acc)}/100).`);
        else { ok = false; notes.push(`Peak vowel /${d.vowel}/ scored ${Math.round(pv.acc)}/100${pv.heard ? ` — still closer to /${pv.heard}/` : ""}. Hold it longer and listen to the model.`); }
        if (w.prominent) notes.push(`✓ “${d.target}” stood out as the prominent word.`);
        else if (A2.groups.some(g => g.nucleus != null)) { ok = false; notes.push(`“${d.target}” didn’t stand out — make it the highest, longest word.`); }
      }
    }
    if (d.kind === "groups") {
      const mids = A2.pauses.filter(p => p.kind !== "boundary");
      if (d.bindPair) {
        const i = W.findIndex((w, k) => norm(w.text) === norm(d.bindPair[0]) && W[k + 1] && norm(W[k + 1].text) === norm(d.bindPair[1]));
        const p = i >= 0 ? A2.pauses.find(x => x.after === i) : null;
        if (i < 0) notes.push(`I couldn’t find “${d.bindPair.join(" ")}” — say the phrase as shown.`), (ok = false);
        else if (p) { ok = false; notes.push(`There was still a ${p.dur.toFixed(1)} s pause inside “${d.bindPair.join(" ")}”. Keep those words together.`); }
        else notes.push(`✓ “${d.bindPair.join(" ")}” stayed together as one unit.`);
      }
      const expected = d.chunks.length - 1;
      const got = A2.pauses.filter(p => p.kind === "boundary").length;
      if (expected > 0) {
        if (got >= Math.ceil(expected / 2)) notes.push(`✓ You paused at ${got} boundar${got === 1 ? "y" : "ies"} (model: ${expected}).`);
        else { ok = false; notes.push(`You paused at ${got} of the ${expected} boundaries shown. Pause briefly at each “/”.`); }
      }
      if (mids.length && !d.bindPair) { ok = false; notes.push(`${mids.length} pause(s) still fell inside a phrase.`); }
    }
    if (d.kind === "prominence") {
      const target = W.find(w => norm(w.text) === norm(d.emphasis[0]));
      const flat = A2.groups.every(g => g.flat || !g.nucleus);
      if (target && target.prominent) notes.push(`✓ “${d.emphasis[0]}” stood out clearly.`);
      else if (!flat && A2.groups.some(g => g.nucleus != null)) { ok = false; const nw = W[A2.groups.find(g => g.nucleus != null).nucleus]; notes.push(`The word that stood out was “${nw.text}”, not “${d.emphasis[0]}”.`); }
      else { ok = false; notes.push(`It still sounded level. Make “${d.emphasis[0]}” higher, longer and a little louder.`); }
    }
    if (d.kind === "say" && d.target && !d.syllables) {
      if (!W.some(w => norm(w.text) === norm(d.target))) { ok = false; notes.push(`I didn’t hear “${d.target}”.`); }
    }
    return { ok, notes };
  }

  /* display helper: capitalise I / I'm and sentence starts */
  function pretty(t, start) {
    let s = String(t).replace(/^i('m|'ll|'d|'ve)?$/, (m, x) => "I" + (x || ""));
    return start ? s.charAt(0).toUpperCase() + s.slice(1) : s;
  }
  function prettyText(s) { return String(s).split(" ").map((w, k) => pretty(w, k === 0)).join(" "); }

  /* ---------- annotated transcript (HTML) ---------- */
  function annotate(A, { highlight = [] } = {}) {
    const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    const hl = new Set(highlight);
    return A.words.map((w, i) => {
      let cls = []; if (w.unclear) cls.push("uw"); if (w.prominent) cls.push("pw");
      if (w.peakVowel && w.peakVowel.acc != null && w.peakVowel.acc < T().peakVowelAccuracy) cls.push("pvbad"); if (hl.has(i)) cls.push("hl");
      const termHit = A.terms.find(o => o.wi === i && !o.unclear);
      if (termHit) cls.push(termHit.confident && !termHit.stressOk ? "tw bad" : "tw");
      const txt = w.unclear ? "▒".repeat(Math.max(3, Math.min(8, w.text.length))) : esc(pretty(w.text, i === 0 || !!(A.words[i - 1] && /[.?!]/.test(A.words[i - 1].punct || "")))) + esc(w.punct || "");
      const p = A.pauses.find(x => x.after === i);
      const pz = p ? ` <span class="pz ${p.kind}" title="${p.dur.toFixed(2)} s pause${p.kind !== "boundary" ? " — " + p.why : ""}">${p.dur >= T().longPauseSec ? "‖" : "|"}</span>` : "";
      return `<span class="w ${cls.join(" ")}" data-i="${i}">${txt}</span>${pz}`;
    }).join(" ");
  }

  /* ---------- rubric suggestion from evidence ---------- */
  function suggestRubric(all) {
    // all = analyses for the whole viva
    const sum = k => all.reduce((s, a) => s + (a.metrics[k] || 0), 0);
    const words = sum("words") || 1, pauses = sum("pauses") || 1;
    const lvl = (v, cuts) => (v <= cuts[0] ? 3 : v <= cuts[1] ? 2 : v <= cuts[2] ? 1 : 0);
    const midRate = sum("midPauses") / pauses, longRate = sum("longGroups") / Math.max(1, all.reduce((s, a) => s + a.groups.length, 0));
    const flatRate = sum("flatGroups") / Math.max(1, all.reduce((s, a) => s + a.groups.length, 0));
    const unclearRate = sum("unclearWords") / words * 100;
    const termObs = all.flatMap(a => a.terms.filter(o => !o.unclear && o.confident));
    const stressBad = termObs.length ? termObs.filter(o => !o.stressOk).length / termObs.length : 0;
    const peaks = all.flatMap(a => a.groups.filter(g => g.peak && g.peak.acc != null));
    const peakBad = peaks.length ? peaks.filter(g => g.peak.acc < T().peakVowelAccuracy).length / peaks.length : 0;
    const vocabIssues = all.reduce((s, a) => s + a.gram.length + (a.register === "clinical" ? a.layUsed.length : 0), 0);
    const termsUsed = all.reduce((s, a) => s + a.metrics.termsUsed, 0);
    const lay = all.filter(a => a.register === "lay");
    return {
      groups: Math.min(lvl(midRate, [0.1, 0.25, 0.45]), lvl(longRate, [0.1, 0.25, 0.5])),
      intelligibility: Math.min(lvl(unclearRate, [1, 3, 7]), lvl(stressBad, [0.05, 0.25, 0.5])),
      prominence: Math.min(lvl(flatRate, [0.1, 0.25, 0.45]), lvl(peakBad, [0.1, 0.25, 0.45])),
      vocab: Math.max(0, Math.min(3, (termsUsed >= 6 ? 3 : termsUsed >= 3 ? 2 : termsUsed >= 1 ? 1 : 0) - Math.min(2, vocabIssues))),
      register: lay.length ? lvl(lay.reduce((s, a) => s + a.jargon.length, 0), [0, 1, 3]) : Math.max(0, 3 - Math.min(3, all.reduce((s, a) => s + (a.register === "clinical" ? a.layUsed.length : 0), 0)))
    };
  }

  window.IMAnalysis = { analyse, evaluateDrill, annotate, suggestRubric, stressLabel, norm, prettyText, peakVowel };
})();
