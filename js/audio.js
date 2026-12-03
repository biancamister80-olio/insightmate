/* =====================================================================
   InsightMate — audio capture and acoustic measures
   Captures microphone audio at 16 kHz mono, streams it to Azure, keeps a copy
   for playback, and measures pitch (F0) and loudness frame-by-frame so that
   pauses and prominence come from the signal itself, not from a guess.
   ===================================================================== */
(function () {
  const SR = 16000;

  const WORKLET = `
  class Tap extends AudioWorkletProcessor {
    process(inputs) { const ch = inputs[0] && inputs[0][0]; if (ch) this.port.postMessage(ch.slice(0)); return true; }
  }
  registerProcessor('im-tap', Tap);`;

  class Resampler {
    constructor(from, to) { this.r = from / to; this.pos = 0; this.last = 0; }
    push(input) {
      if (this.r === 1) return input;
      const out = [];
      let p = this.pos;
      while (p < input.length - 1) {
        const i = Math.floor(p), f = p - i;
        const a = i < 0 ? this.last : input[i];
        out.push(a + (input[i + 1] - a) * f);
        p += this.r;
      }
      this.pos = p - input.length; this.last = input[input.length - 1];
      return Float32Array.from(out);
    }
  }

  class Recorder {
    constructor() { this.chunks = []; this.length = 0; this.active = false; }
    async start({ onChunk, onLevel } = {}) {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: false }
      });
      try { this.ctx = new AudioContext({ sampleRate: SR }); } catch (_) { this.ctx = new AudioContext(); }
      const url = URL.createObjectURL(new Blob([WORKLET], { type: "application/javascript" }));
      await this.ctx.audioWorklet.addModule(url);
      const src = this.ctx.createMediaStreamSource(this.stream);
      this.node = new AudioWorkletNode(this.ctx, "im-tap");
      const mute = this.ctx.createGain(); mute.gain.value = 0;
      src.connect(this.node); this.node.connect(mute); mute.connect(this.ctx.destination);
      const rs = new Resampler(this.ctx.sampleRate, SR);
      this.active = true; this.chunks = []; this.length = 0;
      let lvlAcc = 0, lvlN = 0;
      this.node.port.onmessage = (e) => {
        if (!this.active) return;
        const s = rs.push(e.data);
        if (!s.length) return;
        this.chunks.push(s); this.length += s.length;
        onChunk && onChunk(s);
        for (let i = 0; i < s.length; i++) lvlAcc += s[i] * s[i];
        lvlN += s.length;
        if (lvlN >= 1600) { onLevel && onLevel(Math.min(1, Math.sqrt(lvlAcc / lvlN) * 8)); lvlAcc = 0; lvlN = 0; }
      };
    }
    async stop() {
      this.active = false;
      try { this.node && this.node.disconnect(); } catch (_) {}
      try { this.stream && this.stream.getTracks().forEach(t => t.stop()); } catch (_) {}
      try { this.ctx && await this.ctx.close(); } catch (_) {}
      const out = new Float32Array(this.length); let o = 0;
      this.chunks.forEach(c => { out.set(c, o); o += c.length; });
      this.chunks = [];
      return out;
    }
  }

  function toInt16(f32) {
    const o = new Int16Array(f32.length);
    for (let i = 0; i < f32.length; i++) { const v = Math.max(-1, Math.min(1, f32[i])); o[i] = v < 0 ? v * 0x8000 : v * 0x7fff; }
    return o;
  }

  /* Frame-level measures: 40 ms window, 20 ms hop, pitch by normalised autocorrelation at 8 kHz. */
  function analyseFrames(samples) {
    const n8 = Math.floor(samples.length / 2), x = new Float32Array(n8);
    for (let i = 0; i < n8; i++) x[i] = (samples[2 * i] + samples[2 * i + 1]) * 0.5;
    const win = 320, hop = 160, minLag = 20, maxLag = 107; // 400 Hz .. 75 Hz
    const nF = Math.max(0, Math.floor((n8 - win - maxLag) / hop));
    const db = new Float32Array(nF), f0 = new Float32Array(nF);
    for (let f = 0; f < nF; f++) {
      const s = f * hop; let e = 0;
      for (let i = 0; i < win; i++) e += x[s + i] * x[s + i];
      db[f] = 10 * Math.log10(e / win + 1e-10);
    }
    const sorted = Array.from(db).sort((a, b) => a - b);
    const floor = sorted.length ? sorted[Math.floor(sorted.length * 0.1)] : -100;
    for (let f = 0; f < nF; f++) {
      if (db[f] < floor + 12) continue;
      const s = f * hop; let best = 0, bestLag = 0;
      let e0 = 0; for (let i = 0; i < win; i++) e0 += x[s + i] * x[s + i];
      for (let lag = minLag; lag <= maxLag; lag++) {
        let c = 0, e1 = 0;
        for (let i = 0; i < win; i++) { const b = x[s + i + lag]; c += x[s + i] * b; e1 += b * b; }
        const r = c / Math.sqrt(e0 * e1 + 1e-12);
        if (r > best) { best = r; bestLag = lag; }
      }
      if (best > 0.5 && bestLag) f0[f] = 8000 / bestLag;
    }
    return { hop: 0.02, db, f0, floor };
  }

  const st = hz => 12 * Math.log2(hz / 100);

  /* Measures for a time span (a word or a syllable). */
  function spanFeatures(frames, start, end) {
    if (!frames || !frames.db.length) return null;
    const a = Math.max(0, Math.floor(start / frames.hop)), b = Math.min(frames.db.length, Math.ceil(end / frames.hop));
    if (b <= a) return null;
    let dbPeak = -200; const f = [];
    for (let i = a; i < b; i++) { if (frames.db[i] > dbPeak) dbPeak = frames.db[i]; if (frames.f0[i] > 0) f.push(st(frames.f0[i])); }
    f.sort((p, q) => p - q);
    return {
      dur: end - start, dbPeak,
      f0max: f.length >= 2 ? f[Math.floor(f.length * 0.9)] : null,
      f0mean: f.length ? f.reduce((s, v) => s + v, 0) / f.length : null,
      voiced: f.length
    };
  }

  function encodeWav(samples, sr = SR) {
    const buf = new ArrayBuffer(44 + samples.length * 2), v = new DataView(buf);
    const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    w(0, "RIFF"); v.setUint32(4, 36 + samples.length * 2, true); w(8, "WAVE"); w(12, "fmt ");
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true);
    v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, "data");
    v.setUint32(40, samples.length * 2, true);
    const pcm = toInt16(samples); for (let i = 0; i < pcm.length; i++) v.setInt16(44 + i * 2, pcm[i], true);
    return new Blob([buf], { type: "audio/wav" });
  }

  let current = null;
  function playBlob(blob) {
    return new Promise(res => {
      if (current) { try { current.pause(); } catch (_) {} }
      const a = new Audio(URL.createObjectURL(blob)); current = a;
      a.onended = a.onerror = () => res(); a.play().catch(() => res());
    });
  }
  function playSpan(samples, start, end) {
    if (!samples || !samples.length) return Promise.resolve();
    const a = Math.max(0, Math.floor((start - 0.15) * SR)), b = Math.min(samples.length, Math.ceil((end + 0.2) * SR));
    return playBlob(encodeWav(samples.subarray(a, b)));
  }
  function stopPlayback() { if (current) { try { current.pause(); } catch (_) {} } }

  window.IMAudio = { SR, Recorder, toInt16, analyseFrames, spanFeatures, encodeWav, playBlob, playSpan, stopPlayback };
})();
