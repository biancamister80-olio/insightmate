# InsightMate — Practice Viva Voce (oral proficiency coach)

InsightMate runs a practice viva voce. Students read a case and answer the examiner aloud. InsightMate then analyses **how** they spoke:

- **Thought groups and pauses.** Are pauses at phrase and clause boundaries, or inside phrases? Are any stretches too long for a listener to process?
- **Prominence.** Does a key word stand out in each thought group, or is the delivery flat?
- **Word stress on discipline terms.** For example, ta·chy·**CAR**·di·a.
- **The peak vowel.** This is the vowel of the stressed syllable in each thought group's prominent word. It is the **only** sound-level (segmental) feature InsightMate gives feedback on.
- **Discipline vocabulary**, using Nation's aspects of productive word knowledge.

InsightMate **never guesses** what a student said. If the speech recogniser is unsure about any stretch, that stretch is hidden (▒▒▒) and InsightMate asks the student to say it again. If the repeat still can't be understood, the student types what they meant and says it once more. InsightMate then compares what the student intended with what it heard, which shows which word caused the breakdown. Feedback on that word is limited to its word stress and, if it was the prominent word, its peak vowel.

There are two modes:

| Mode | During the viva | At the end |
|---|---|---|
| **Practice** | Asks for clarification, gives feedback on one priority issue, plays a model, then runs a listen-and-repeat drill with measured results | Report |
| **Exam** | Asks for clarification only (as a real examiner would) | Report with feedback, plus a "Practise these now" drill for each question |

With no server configured, the site runs in **Demo mode**: scripted sample answers show the whole flow without a microphone or Azure.

---

## What's in the repository

```
index.html            page layout and InsightMate brand styling
config.js             site settings (server URL, voices, analysis thresholds) — NO keys
content.js            cases, questions, target vocabulary, oral-proficiency rubric  ← edit this
assets/               InsightMate logo
js/audio.js           microphone capture, pitch/loudness measurement, playback
js/speech.js          Azure Speech (recognition + pronunciation assessment + voices), Demo provider
js/analysis.js        rule-based analysis: pauses, thought groups, prominence, word stress, Nation
js/coach.js           clarification wording, AI coach call + validation, spoken models
js/prompt.js          the AI coach's instructions  ← edit to change the coaching approach
js/app.js             screens and flow
worker/worker.js      Cloudflare Worker that keeps your Azure keys secret
worker/wrangler.toml  Worker settings (for the command-line route)
docs/how-insightmate-listens.md   pedagogy and measurement design, limitations
```

---

## Setup (about 45 minutes)

You need three things: Azure (speech and AI), a Cloudflare Worker (a small, free server that holds the keys) and GitHub Pages (hosts the website).

### Step 1 — Azure Speech (required for real speech)

1. In the Azure portal (through your institution), create a **Speech** resource (shown as Azure AI Speech, or Speech under Foundry Tools).
   - **Region:** Australia East keeps processing in Australia. Check that *pronunciation assessment* is listed for the region you choose.
   - **Pricing tier:** Standard (S0). The free F0 tier is fine for a small sandpit.
2. Open the resource and go to **Keys and Endpoint**. Copy **Key 1** and the **Location/Region** (e.g. `australiaeast`).

> Locale note: Azure offers its own *prosody* assessment only for `en-US`. InsightMate measures pauses, thought groups and prominence itself, so `en-AU` (the default in `config.js`) works fully. Switching `recognitionLocale` to `en-US` adds Azure's prosody feedback but assesses against a US English model.

### Step 2 — Azure OpenAI (optional, recommended)

Without this step, InsightMate still works using its rule-based feedback. The AI coach adds richer explanations and comments on collocation, concept and association, and on register.

1. Create an **Azure OpenAI** resource (also listed under Foundry), preferably in an Australian region.
2. Deploy a chat model (e.g. `gpt-4o-mini` is fast and inexpensive) and note the **deployment name**.
3. Copy the **endpoint** (e.g. `https://my-resource.openai.azure.com`) and **Key 1**.

### Step 3 — Cloudflare Worker (the key-holding proxy)

You can do all of this in the browser, without installing anything.

1. Sign up at <https://dash.cloudflare.com> (the free plan is enough).
2. Go to **Compute → Workers & Pages → Create application**. Choose the **Hello World** Worker starter (not "Import a repository" or "Upload static files"). Name it `insightmate-proxy` and click **Deploy**.
3. Click **Edit code**. Delete the sample code, paste the entire contents of `worker/worker.js` and click **Deploy**.
4. Go to **Settings → Variables and Secrets** and add the following. Use type **Secret** for the keys and the access code.

   | Name | Type | Value |
   |---|---|---|
   | `AZURE_SPEECH_KEY` | Secret | Speech Key 1 |
   | `AZURE_SPEECH_REGION` | Text | e.g. `australiaeast` |
   | `AZURE_OPENAI_KEY` | Secret | OpenAI Key 1 (optional) |
   | `AZURE_OPENAI_ENDPOINT` | Text | e.g. `https://my-resource.openai.azure.com` |
   | `AZURE_OPENAI_DEPLOYMENT` | Text | your deployment name |
   | `AZURE_OPENAI_API_VERSION` | Text | `2024-10-21` (change only if your model needs a newer version) |
   | `ACCESS_CODE` | Secret | a code you give testers, e.g. `viva-sandpit-2026` |
   | `ALLOWED_ORIGINS` | Text | `https://YOUR-GITHUB-USERNAME.github.io,http://localhost:8000` |

5. Copy the Worker's URL, e.g. `https://insightmate-proxy.yourname.workers.dev`.

*Command-line alternative:* edit `worker/wrangler.toml`, then run `npx wrangler deploy` and `npx wrangler secret put AZURE_SPEECH_KEY` (and the same for each secret).

**What the Worker does:** it returns a 10-minute Azure Speech token, so the browser can stream audio directly to Azure (no audio passes through Cloudflare). It also forwards AI-coach requests to Azure OpenAI. It rejects requests that come from any other website or that don't include the access code.

### Step 4 — Configure and publish on GitHub Pages

1. In `config.js`, set `proxyUrl` to your Worker URL. Never put keys in this file, because it is public.
2. Create a GitHub repository (e.g. `insightmate`) and upload all of the files, keeping the folder structure.
3. In the repository, go to **Settings → Pages → Source: Deploy from a branch**, choose `main` and `/ (root)`, then click **Save**.
4. After a minute, the site is live at `https://YOUR-GITHUB-USERNAME.github.io/insightmate/`. Make sure that origin (`https://YOUR-GITHUB-USERNAME.github.io`) is in `ALLOWED_ORIGINS`.
5. Open the site, enter the access code, click **Test connection** and check that Speech ✓ and AI coach ✓ both appear.

**Testing on your own computer:** in the project folder, run `python3 -m http.server 8000` and open <http://localhost:8000>. The microphone only works on `https://` sites or `localhost`.

---

## Editing content

Everything you are likely to change is in `content.js`:

- **Cases and questions.** Each question has a `listener` and a `register`. `register` is `"clinical"` for an examiner or clinician and `"lay"` for a patient or family member; it drives the register (constraints-on-use) feedback.
- **`targetTerms`** for each case. Each term has its syllables and stressed syllable (`stress`, counted from 0), word-family `forms`, word `parts`, plain-language equivalents (`lay`), `collocations` and a `model` sentence for drills. **All of these are drafts. Please have them checked by a discipline expert and a language specialist.**
- **`IM_RUBRIC`.** The draft oral-proficiency rubric (5 criteria × 4 levels).
- **`demo`** answers. These are only used in Demo mode; the markup is explained in the file.

The coaching approach (priorities, tone, Nation framing) is set in `js/prompt.js`. Detection thresholds (pause length, confidence cut-offs, what counts as "flat", the peak-vowel accuracy cut-off) are in `config.js` and can be tuned during the sandpit phase.

---

## Privacy, data and ethics (sandpit)

- InsightMate **stores nothing on a server**. Recordings and results exist only in the open browser tab and disappear when it is closed. Students can download a .txt report or print to PDF.
- Audio is sent to **Azure Speech** for recognition and pronunciation assessment. Transcripts and measures, but no audio, are sent to **Azure OpenAI** if it is enabled. Under Microsoft's standard terms, these services don't keep your data for training. Confirm the data-processing terms, retention settings and region with your institution's IT and privacy officers.
- Get **ethics approval** before you use InsightMate with real students, especially if you plan to collect data for research. If you will need logs for research, that requires a deliberate change (e.g. a consented export), which you should design together with your ethics application.
- Automatic measures are estimates. InsightMate presents them as practice feedback, lets students change the rubric levels it suggests, and should not be used for summative assessment.

---

## Known limitations (check these during the sandpit)

- **Prominence detection** uses pitch, loudness and duration measured in the browser. It works best with a headset in a quiet room. Background noise and an open laptop microphone reduce accuracy.
- **Peak vowels** are only judged when the thought group has a clear prominent word, its stressed syllable is clear, and Azure returns phoneme timings. Otherwise nothing is said.
- **Word stress** is only judged when syllable timings are available from Azure and the result is clear. Otherwise InsightMate says it "couldn't measure reliably" and does not judge.
- **Clause boundaries** are inferred from Azure's punctuation and simple grammatical cues, so occasionally a natural pause may be flagged, or a problem pause missed.
- **Speech recognition** is less accurate for some accents. Because of this, unclear stretches are always turned into clarification requests rather than interpreted. Track how often clarification is triggered for different speaker groups during piloting.
