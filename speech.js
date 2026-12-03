/* =====================================================================
   InsightMate — services: proxy, Azure Speech (recognition + pronunciation
   assessment + neural TTS) and a Demo provider that mimics them.
   ===================================================================== */
(function () {
  const CFG = window.IM_CONFIG;
  const TICK = 1e-7; // Azure offsets/durations are in 100-ns ticks

  const store = {
    get(k) { try { return sessionStorage.getItem(k) || ""; } catch (_) { return ""; } },
    set(k, v) { try { sessionStorage.setItem(k, v); } catch (_) {} }
  };

  const Proxy = {
    accessCode: store.get("im-access"),
    base() { return (CFG.proxyUrl || "").replace(/\/+$/, ""); },
    async post(path, body) {
      const r = await fetch(this.base() + path, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Access-Code": this.accessCode || "" },
        body: JSON.stringify(body || {})
      });
      let data = null; try { data = await r.json(); } catch (_) {}
      if (!r.ok) throw new Error((data && data.error) || ("Proxy error " + r.status));
      return data;
    },
    async health() { return this.post("/health"); }
  };

  /* ---------------- Azure ---------------- */
  const Azure = {
    token: null, region: null, exp: 0,
    async auth() {
      if (this.token && Date.now() < this.exp) return;
      const r = await Proxy.post("/speech-token");
      this.token = r.token; this.region = r.region; this.exp = Date.now() + 8 * 60 * 1000;
    },
    sdk() { if (!window.SpeechSDK) throw new Error("Azure Speech SDK did not load (check your internet connection)."); return window.SpeechSDK; },

    /* Start streaming recognition. reference = "" for unscripted answers, or the drill text for scripted practice. */
    async start({ reference = "", locale = CFG.recognitionLocale } = {}) {
      await this.auth();
      const sdk = this.sdk();
      const cfg = sdk.SpeechConfig.fromAuthorizationToken(this.token, this.region);
      cfg.speechRecognitionLanguage = locale;
      cfg.outputFormat = sdk.OutputFormat.Detailed;
      cfg.requestWordLevelTimestamps();
      // Longer segmentation silence keeps a speaker's natural pauses inside one result.
      cfg.setProperty(sdk.PropertyId.Speech_SegmentationSilenceTimeoutMs, "1500");
      const push = sdk.AudioInputStream.createPushStream(sdk.AudioStreamFormat.getWaveFormatPCM(16000, 16, 1));
      const rec = new sdk.SpeechRecognizer(cfg, sdk.AudioConfig.fromStreamInput(push));
      const pa = sdk.PronunciationAssessmentConfig.fromJSON(JSON.stringify({
        referenceText: reference, gradingSystem: "HundredMark", granularity: "Phoneme",
        phonemeAlphabet: "IPA", nBestPhonemeCount: 3, enableMiscue: !!reference
      }));
      if (locale === "en-US") { try { pa.enableProsodyAssessment = true; } catch (_) {} }
      pa.applyTo(rec);
      const segs = []; let error = null; let stoppedResolve; const stopped = new Promise(r => (stoppedResolve = r));
      rec.recognized = (_, e) => {
        if (e.result.reason === sdk.ResultReason.RecognizedSpeech) {
          try { segs.push(JSON.parse(e.result.properties.getProperty(sdk.PropertyId.SpeechServiceResponse_JsonResult))); } catch (_) {}
        }
      };
      rec.canceled = (_, e) => { if (e.reason === sdk.CancellationReason.Error) error = e.errorDetails; stoppedResolve(); };
      rec.sessionStopped = () => stoppedResolve();
      await new Promise((res, rej) => rec.startContinuousRecognitionAsync(res, rej));
      return {
        write: (f32) => push.write(window.IMAudio.toInt16(f32).buffer),
        async finish() {
          push.close();
          await Promise.race([stopped, new Promise(r => setTimeout(r, 12000))]);
          await new Promise(r => rec.stopContinuousRecognitionAsync(r, r));
          rec.close();
          if (error && !segs.length) throw new Error("Speech service: " + error);
          return parseAzure(segs);
        }
      };
    },

    async speak(ssml) {
      await this.auth();
      const sdk = this.sdk();
      const cfg = sdk.SpeechConfig.fromAuthorizationToken(this.token, this.region);
      cfg.speechSynthesisOutputFormat = sdk.SpeechSynthesisOutputFormat.Audio24Khz48KBitRateMonoMp3;
      const synth = new sdk.SpeechSynthesizer(cfg, null);
      const result = await new Promise((res, rej) => synth.speakSsmlAsync(ssml, res, rej));
      synth.close();
      if (!result.audioData || !result.audioData.byteLength) throw new Error("No audio returned");
      await window.IMAudio.playBlob(new Blob([result.audioData], { type: "audio/mpeg" }));
    }
  };

  /* Convert Azure detailed JSON into InsightMate's word list. Nothing is invented:
     fields Azure does not return stay null. */
  function parseAzure(segs) {
    const words = []; const displays = [];
    segs.forEach(j => {
      const nb = (j.NBest && j.NBest[0]) || {};
      displays.push(nb.Display || j.DisplayText || "");
      const segConf = typeof nb.Confidence === "number" ? nb.Confidence : null;
      const segWords = [];
      (nb.Words || []).forEach(w => {
        const pa = w.PronunciationAssessment || {};
        const prosody = pa.Feedback && pa.Feedback.Prosody;
        const word = {
          text: String(w.Word || "").toLowerCase(),
          start: w.Offset * TICK, end: (w.Offset + w.Duration) * TICK,
          conf: typeof w.Confidence === "number" ? w.Confidence : segConf,
          acc: typeof pa.AccuracyScore === "number" ? pa.AccuracyScore : null,
          err: pa.ErrorType || "None",
          syl: (w.Syllables || []).map(s => ({ text: s.Syllable || s.Grapheme || "", start: s.Offset * TICK, end: (s.Offset + s.Duration) * TICK,
            acc: s.PronunciationAssessment ? s.PronunciationAssessment.AccuracyScore : null })),
          ph: (w.Phonemes || []).map(p => ({ p: p.Phoneme, start: p.Offset * TICK, end: (p.Offset + p.Duration) * TICK,
            acc: p.PronunciationAssessment ? p.PronunciationAssessment.AccuracyScore : null,
            heard: p.PronunciationAssessment && p.PronunciationAssessment.NBestPhonemes ? p.PronunciationAssessment.NBestPhonemes.map(n => n.Phoneme) : [] })),
          azureProsody: prosody ? {
            breakErr: (prosody.Break && prosody.Break.ErrorTypes) || [],
            breakLen: prosody.Break && prosody.Break.BreakLength ? prosody.Break.BreakLength * TICK : null,
            monotone: !!(prosody.Intonation && (prosody.Intonation.ErrorTypes || []).includes("Monotone"))
          } : null,
          punct: ""
        };
        if (word.err === "Omission") return; // scripted mode: word in reference not said — keep out of the spoken stream
        segWords.push(word);
      });
      alignPunctuation(segWords, nb.Display || "");
      words.push(...segWords);
    });
    words.sort((a, b) => a.start - b.start);
    words.forEach((w, i) => (w.i = i));
    return { words, display: displays.join(" ").trim(), source: "azure" };
  }

  /* Carry punctuation from the Display text onto words (used only as a weak cue for clause boundaries). */
  function alignPunctuation(words, display) {
    const toks = display.split(/\s+/).filter(Boolean);
    const norm = t => t.toLowerCase().replace(/[^a-z0-9']/g, "");
    let j = 0;
    words.forEach(w => {
      for (let k = j; k < Math.min(toks.length, j + 4); k++) {
        if (norm(toks[k]) === norm(w.text)) { const m = toks[k].match(/[,.;:?!]+$/); w.punct = m ? m[0] : ""; j = k + 1; return; }
      }
    });
  }

  /* ---------------- Browser fallback TTS (Demo mode) ---------------- */
  function browserSpeak(chunks) {
    return new Promise(resolve => {
      if (!window.speechSynthesis) return resolve();
      speechSynthesis.cancel();
      const v = speechSynthesis.getVoices().find(v => v.lang === "en-AU") || speechSynthesis.getVoices().find(v => /^en/.test(v.lang));
      let i = 0;
      const next = () => {
        if (i >= chunks.length) return resolve();
        const c = chunks[i++];
        const u = new SpeechSynthesisUtterance(c.text); u.lang = "en-AU"; u.rate = 0.95; if (v) u.voice = v;
        u.onend = () => setTimeout(next, c.pauseAfter || 0); u.onerror = () => resolve();
        speechSynthesis.speak(u);
      };
      next();
    });
  }

  /* ---------------- Demo provider: builds Azure-like data from scripted markup ---------------- */
  const Demo = {
    build(markup, { fixAll = false } = {}) {
      const words = []; let t = 0.4; let flat = false; let gi = 0;
      const tokens = markup.split(/\s+/).filter(Boolean);
      let hash = 7;
      tokens.forEach(tok => {
        if (tok === "|" || tok === "||") { t += tok === "|" ? 0.38 : 0.95; flat = false; gi++; return; }
        if (tok === "~") { flat = true; return; }
        let prom = false, unclear = false, stressAt = null;
        if (tok.startsWith("^")) { prom = true; tok = tok.slice(1); }
        if (tok.startsWith("?")) { unclear = true; tok = tok.slice(1); }
        const sm = tok.match(/@(\d)/); if (sm) { stressAt = +sm[1]; tok = tok.replace(/@\d/, ""); }
        let demoVowel = null;
        const vm = tok.match(/%([^>%,.;:?!\s]+)(?:>([^,.;:?!\s]+))?/);
        if (vm) { demoVowel = { v: vm[1], acc: vm[2] && !fixAll ? 41 : 91, heard: vm[2] && !fixAll ? vm[2] : null, syl: null }; tok = tok.replace(vm[0], ""); }
        const punct = (tok.match(/[,.;:?!]+$/) || [""])[0];
        const text = tok.replace(/[,.;:?!]+$/, "").toLowerCase();
        const nSyl = Math.max(1, (text.match(/[aeiouy]+/g) || []).length);
        const dur = 0.09 + nSyl * 0.15;
        hash = (hash * 31 + text.length) % 97;
        const jitter = ((hash % 7) - 3) * 0.3;
        const w = { text, start: t, end: t + dur, conf: unclear && !fixAll ? 0.38 : 0.93, acc: unclear && !fixAll ? 24 : 88,
          err: "None", syl: [], ph: [], azureProsody: null, punct, group: gi,
          feat: { dur, dbPeak: -20 + jitter + (prom ? 6 : 0) + (flat ? -jitter : 0), f0max: 8 + jitter + (prom ? 4.5 : 0) + (flat ? -jitter : 0), f0mean: 6, voiced: 10 } };
        if (stressAt !== null && !fixAll) w.demoStress = stressAt;
        if (demoVowel) w.demoVowel = demoVowel;
        words.push(w); t += dur + 0.04;
        if (punct && /[.?!]/.test(punct)) t += 0.06;
      });
      // add natural final-word prominence in each non-flat group when none was marked
      const groups = {};
      words.forEach(w => (groups[w.group] = groups[w.group] || []).push(w));
      Object.values(groups).forEach(g => {
        const isFlat = markup.includes("~") && g.every(w => Math.abs(w.feat.f0max - 8) < 0.01);
        if (isFlat) return;
        if (!g.some(w => w.feat.f0max >= 12)) {
          const c = [...g].reverse().find(w => !window.IM_FUNCTION_WORDS.has(w.text));
          if (c) { c.feat.f0max += 3.5; c.feat.dbPeak += 4; }
        }
      });
      words.forEach((w, i) => (w.i = i));
      return { words, display: markup.replace(/[|^?~]|@\d|%\S+?(?=[\s,.;:?!]|$)/g, "").replace(/\s+/g, " ").trim(), source: "demo" };
    }
  };

  window.IMServices = { Proxy, Azure, Demo, browserSpeak, store };
})();
