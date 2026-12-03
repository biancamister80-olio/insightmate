# How InsightMate listens — design notes

## Principle 1: evidence, not inference

The AI language model **never hears the audio**, so it cannot invent what a student "probably said". The pipeline separates measurement from interpretation:

1. **Measure** (Azure Speech + browser). Azure returns each word with its timing, a recognition confidence score and an accuracy score, plus syllable and phoneme timings and scores. The browser measures pitch (F0), loudness and duration every 20 ms from the same audio, so the acoustic measures and the word timings line up exactly.
2. **Detect** (rule-based, `js/analysis.js`). The rules find pauses, thought groups, prominence, the peak vowel of each prominent word, word stress on target terms, unclear stretches and vocabulary patterns. Each issue carries its evidence (the words involved, timings and scores).
3. **Clarify**. Any word below the confidence or accuracy thresholds is hidden as ▒▒▒ and becomes a request to repeat that part. The repeat goes through these steps:
   - **Clear and confirmed by the student.** The confirmed words replace the gap.
   - **Still unclear.** The student types what they meant, then says it again. InsightMate runs *scripted* assessment against the typed words to find the word that was hardest to recognise. Feedback on that word is limited to its **word stress** (for target terms) and its **peak vowel** (when it is the prominent word). This becomes the top-priority "Being understood" issue.
4. **Coach** (optional AI, `js/coach.js` + `js/prompt.js`). The AI receives the annotated transcript, with [?] where words were unclear, plus the measures (word stress on terms and peak vowels). It returns explanations, up to three extra language observations, notes against Nation's aspects and a suggested priority. **Validation** removes any AI comment that quotes words not in the clear transcript, or that touches an unclear stretch.

## Principle 2: the only segmental focus is the peak vowel

InsightMate gives feedback on **one** segmental feature: the **peak vowel**. This is the vowel of the stressed syllable in the **prominent word** (nucleus) of a thought group. It never comments on any other vowel or on any consonant.

- **Why:** the peak vowel is the longest, loudest and highest sound in the thought group, so it is the listener's anchor. If it is unclear, the key word is the one most likely to be misheard. Focusing segmental work here ties sound quality to prominence and meaning, instead of chasing every sound.
- **How it's found:**
  1. Detect the thought group's prominent word.
  2. Find that word's stressed syllable. For target terms this comes from the content data. For other words it is measured from pitch, loudness and duration, and must be a clear winner.
  3. Take the vowel phoneme in that syllable, with its Azure accuracy score and the phoneme it was heard as.
- **When feedback is given:** only when the peak vowel's accuracy is below `peakVowelAccuracy` (default 60). If there is no prominent word, the stressed syllable is unclear, or phoneme timings are missing, nothing is said.
- **Drill:** say the word twice on its own (holding the peak vowel), then the thought group with that word as the high point. InsightMate re-measures both the peak vowel and whether the word stood out.

## Principle 3: word stress on target words

Word stress on discipline (target) terms is assessed **every time a target term is spoken**, whether or not it is the prominent word. Stress is measured per syllable from pitch, loudness and duration using Azure's syllable or phoneme timings. It is judged against the expected pattern in `content.js` (e.g. ta·chy·**CAR**·di·a), and only when the measurement is clear (sufficient margin). Otherwise InsightMate says it could not measure reliably and does not judge.

## What each measure means

| Feature | How it's detected | Feedback trigger |
|---|---|---|
| Pause | Silence ≥ 0.25 s between words | — |
| Pause inside a phrase | The pause falls inside a known collocation, term or lay phrase, or straight after a function word that belongs to the next word (*the \| patient*, *his \| blood pressure*) | "Pausing inside a phrase" drill |
| Hesitation | Silence ≥ 1.0 s that isn't at a clause boundary | counted as inside-phrase |
| Overlong thought group | More than 12 words or more than 4.5 s without a pause | "Breaking a long stretch" drill with suggested `/` boundaries |
| Prominence | Within each group: a z-score combining highest pitch, peak loudness and duration per syllable; a clear winner is marked as the prominent word | — |
| Flat group | Pitch range < 2 semitones **and** loudness range < 3 dB across 3 or more content words | "Making key information prominent" drill |
| **Peak vowel** | Vowel of the stressed syllable in the prominent word; Azure phoneme accuracy and the phoneme it was heard as | Accuracy < 60 → "Peak vowel" drill (ranked higher when the word is a target term) |
| **Word stress** (target terms) | Per-syllable prominence score vs the expected stress pattern | Clear mismatch → "Word stress" drill |
| Unclear | Recognition confidence < 0.55 or accuracy < 30 | Clarification request — never interpreted |

All thresholds are in `config.js`.

## Nation's aspects (productive, oral)

| Aspect | Rule-based evidence | AI coach adds |
|---|---|---|
| Spoken form | Word stress on target terms; peak vowel when the term is the prominent word | explanation |
| Written form | Not assessed in an oral task | — |
| Word parts | Choice of word-family member (*tachycardia* vs *tachycardic*) | affix/meaning links |
| Form and meaning | Discipline term used vs everyday phrase where a clinician is the listener | — |
| Concept and referents | — | e.g. *sepsis* used as if it meant *infection* |
| Associations | — | links between terms and concepts |
| Grammatical functions | Noun after *is*, adjective after *has* | other patterns |
| Collocations | Expected collocations used | non-typical collocations |
| Constraints on use | Unexplained clinical terms to a lay listener; lay phrases to a clinician | tone and register |

## Priority order (intelligibility principle)

1. Words the listener could not understand (clarification, and the "Being understood" issue)
2. Word stress, then sound accuracy, on discipline terms. Sound accuracy means the **peak vowel**, which is assessed only when the term is the prominent word of its thought group.
3. Peak vowel quality (prominent words that are not target terms) and flat prominence
4. Pauses inside phrases
5. Overlong thought groups
6. Word form (grammatical function and word parts)
7. Discipline term vs everyday phrase (form–meaning)
8. Register / constraints on use

The AI coach may choose a different first priority, but only from issues that passed validation.
