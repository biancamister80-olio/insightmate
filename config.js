/* =====================================================================
   InsightMate — site configuration
   This file is public (it ships with the website). Never put API keys here.
   Keys live only in the Cloudflare Worker (see README.md, Step 3).
   ===================================================================== */
window.IM_CONFIG = {
  // URL of your Cloudflare Worker, e.g. "https://insightmate-proxy.yourname.workers.dev"
  // Leave empty to run in Demo mode only (no microphone analysis, no AI).
  proxyUrl: "https://insightmate-proxy.b-mister.workers.dev",

  // Speech recognition / pronunciation-assessment locale.
  // "en-AU" = Australian English model (accuracy, phoneme and word timing data).
  // "en-US" = adds Azure's own prosody feedback (breaks, monotone) — Azure only offers
  //           prosody assessment for en-US. InsightMate measures pauses and prominence
  //           itself, so en-AU still gets thought-group and prominence feedback.
  recognitionLocale: "en-AU",

  // Azure neural voices (must exist in your Speech resource's region)
  examinerVoice: "en-AU-WilliamNeural",
  coachVoice: "en-AU-NatashaNeural",
  modelLocale: "en-AU",

  // Analysis thresholds — tune during the sandpit phase
  thresholds: {
    pauseSec: 0.25,          // silence ≥ this between words = a pause
    longPauseSec: 1.0,       // silence ≥ this = a long pause / hesitation
    unclearConfidence: 0.55, // word recognition confidence below this = "unclear" → ask, don't guess
    unclearAccuracy: 30,     // pronunciation accuracy below this = "unclear"
    lowAccuracy: 60,         // word accuracy below this = "hardest word to recognise" in the clarification path
    peakVowelAccuracy: 60,   // peak vowel (stressed vowel of a thought group's prominent word) below this = feedback.
                             // The peak vowel is the ONLY segmental feature InsightMate gives feedback on.
    longGroupWords: 12,      // a thought group longer than this is hard for a listener to process
    longGroupSec: 4.5,
    flatSemitones: 2.0,      // pitch range within a group below this (and…)
    flatDb: 3.0,             // …loudness range below this = "flat" (no clear prominence)
    maxDrillAttempts: 3
  },

  // Turn the AI coach (Azure OpenAI via the Worker) on or off.
  // When off, or when the call fails, InsightMate uses its built-in rule-based feedback only.
  useAICoach: false
};
