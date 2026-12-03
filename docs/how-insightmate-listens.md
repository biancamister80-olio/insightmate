# How InsightMate listens — design notes

## Principle: evidence, not inference

The AI language model **never hears the audio**, so it cannot invent what a student "probably said". The pipeline separates measurement from interpretation:

1. **Measure** (Azure Speech + browser). Azure returns each word with its timing, a recognition confidence score, an accuracy score, and syllable and phoneme scores. The browser measures pitch (F0), loudness and duration every 20 ms from the same audio, so the acoustic measures and the word timings line up exactly.
2. **Detect** (rule-based, `js/analysis.js`). The rules find pauses, thought groups, prominence, word stress on target terms, unclear stretches and vocabulary patterns. Each issue carries its evidence (the words involved, timings and scores).
3. **Clarify**. Any word below the confidence or accuracy thresholds is hidden as ▒▒▒ and becomes a request to repeat that part. The repeat goes through these steps:
   - **Clear and confirmed by the student.** The confirmed words replace the gap.
   - **Still unclear.** The student types what they meant, then says it again. InsightMate runs *scripted* pronunciation assessment against the typed words. This shows which word and which sounds (heard as which phonemes) caused the breakdown. It becomes the top-priority "Being understood" issue.
4. **Coach** (optional AI, `js/coach.js` + `js/prompt.js`). The AI receives the annotated transcript, with [?] where words were unclear, plus the measures. It returns explanations, up to three extra language observations, notes against Nation's aspects and a suggested priority. **Validation** removes any AI comment that quotes words not in the clear transcript, or that touches an unclear stretch.

## What each measure means

| Feature | How it's detected | Feedback trigger |
|---|---|---|
| Pause | Silence ≥ 0.25 s between words | — |
| Pause inside a phrase | The pause falls inside a known collocation, term or lay phrase, or straight after a function word that belongs to the next word (*the \| patient*, *his \| blood pressure*) | "Pausing inside a phrase" drill |
| Hesitation | Silence ≥ 1.0 s that isn't at a clause boundary | counted as inside-phrase |
| Overlong thought group | More than 12 words or more than 4.5 s without a pause | "Breaking a long stretch" drill with suggested `/` boundaries |
| Prominence | Within each group: a z-score combining highest pitch, peak loudness and duration per syllable; a clear winner is marked as the prominent word | — |
| Flat group | Pitch range < 2 semitones **and** loudness range < 3 dB across 3 or more content words | "Making key information prominent" drill |
| Word stress | For target terms: the same score computed per syllable using Azure's syllable or phoneme timings | Flagged only when the measurement is clear (sufficient margin) |
| Unclear | Recognition confidence < 0.55 or accuracy < 30 | Clarification request — never interpreted |

All thresholds are in `config.js`.

## Nation's aspects (productive, oral)

| Aspect | Rule-based evidence | AI coach adds |
|---|---|---|
| Spoken form | Measured word stress and accuracy on target terms | explanation |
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
2. Word stress, then sound accuracy, on discipline terms
3. Pauses inside phrases
4. Overlong thought groups
5. Word form (grammatical function and word parts)
6. Discipline term vs everyday phrase (form–meaning)
7. Register / constraints on use
8. Flat prominence

The AI coach may choose a different first priority, but only from issues that passed validation.
