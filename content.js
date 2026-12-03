/* =====================================================================
   InsightMate — CONTENT
   Edit cases, questions, target vocabulary and the rubric here.
   Everything marked DRAFT was written as a starting point and needs checking
   by a discipline expert and a language specialist.
   ===================================================================== */

/* ---------- Oral proficiency rubric (DRAFT) ----------
   Levels are suggested automatically from measured evidence, then the student
   confirms or changes them. Each criterion lists the measures that feed it. */
window.IM_RUBRIC = {
  title: "Oral proficiency in the viva (DRAFT rubric)",
  levels: [
    { label: "Emerging",   points: 1 },
    { label: "Developing", points: 2 },
    { label: "Proficient", points: 3 },
    { label: "Advanced",   points: 4 }
  ],
  criteria: [
    { id: "groups", name: "Thought groups & pausing",
      basis: "Pauses at phrase/clause boundaries vs inside phrases; length of thought groups",
      descriptors: [
        "Frequent pauses inside phrases break up meaning; listener must reconstruct the message.",
        "Some pauses inside phrases or overlong groups; meaning is mostly recoverable.",
        "Pauses mostly at phrase and clause boundaries; groups are a manageable length.",
        "Consistently chunks information into clear thought groups that guide the listener."
      ]},
    { id: "prominence", name: "Prominence & peak vowels",
      basis: "Pitch/loudness/length contrast within groups; clarity of the peak vowel in each prominent word",
      descriptors: [
        "Little pitch or loudness contrast; key information is not highlighted, or peak vowels are unclear.",
        "Some prominence, but often missing in longer groups; peak vowels sometimes unclear.",
        "Key information is usually prominent, with clear, sustained peak vowels.",
        "Prominence and clear peak vowels are used strategically to signal priority, contrast and urgency."
      ]},
    { id: "intelligibility", name: "Intelligibility & word stress",
      basis: "Unclear words needing clarification; word-stress placement on discipline terms",
      descriptors: [
        "Several words cannot be understood without repetition.",
        "Occasional words need clarification; some misplaced word stress on key terms.",
        "Almost all words understood first time; key terms carry correct stress.",
        "Fully intelligible; discipline terms consistently carry correct word stress."
      ]},
    { id: "vocab", name: "Discipline-specific vocabulary (Nation)",
      basis: "Spoken form, word parts, form–meaning, collocation and grammatical use of target terms",
      descriptors: [
        "Relies on general words; discipline terms absent, misused or in the wrong word form.",
        "Uses some discipline terms; word form, collocation or meaning not always accurate.",
        "Uses discipline terms accurately in appropriate word forms and collocations.",
        "Uses a precise range of terms, word families and collocations flexibly."
      ]},
    { id: "register", name: "Comprehensibility & register",
      basis: "Adjusting vocabulary and delivery to the listener (clinician vs patient/family)",
      descriptors: [
        "Language does not suit the listener (e.g. jargon to family, vague terms to clinicians).",
        "Partly adjusts language to the listener; some mismatches remain.",
        "Adjusts terminology and explanation to the listener appropriately.",
        "Moves smoothly between technical and plain language, checking understanding."
      ]}
  ]
};

/* ---------- Words that rarely carry prominence or end a thought group ---------- */
window.IM_FUNCTION_WORDS = new Set(("a an the of to in on at for with by from and or but so as is are was were be been being am " +
  "i you he she it we they me him her us them my your his its our their this that these those which who " +
  "would will can could should may might must do does did have has had not no very just also then there " +
  "about into over after before than if because when while what how um uh er").split(" "));

/* Words after which a pause usually splits a phrase (e.g. "the | patient", "his | blood pressure") */
window.IM_BINDING_WORDS = new Set(("a an the of to in on at for with by from his her my your their our its this that these those " +
  "very is are was were be am has have had").split(" "));

/* ---------- Cases ----------
   targetTerms: discipline vocabulary for this case (DRAFT — please check).
     syllables + stress (0-based index of the primary-stressed syllable) drive word-stress feedback.
     forms: word-family members (Nation: word parts / grammatical functions).
     parts: morphology (Nation: word parts).
     lay: plain-language equivalents (Nation: constraints on use / register).
     collocations: expected partners (Nation: collocations).
   questions[].register: "clinical" (examiner/clinician listener) or "lay" (patient/family listener).
   questions[].demo: scripted answer used in Demo mode only. Markup:
     |  short pause   ||  long pause   ^word  prominent   ?word  unclear (low confidence)
     word@k  stress realised on syllable k   ~  start of a flat (monotone) group
     word%v>x  peak vowel /v/ realised unclearly (closer to /x/)   word%v  peak vowel clear       */
window.IM_CASES = [
  {
    id: "sepsis-postop",
    title: "Post-operative deterioration",
    unit: "Sample — acute care",
    summary: "Day 2 after bowel surgery: a patient becomes febrile, tachycardic and confused.",
    readingSec: 120,
    briefing: {
      patient: "Graham Whitaker, 68 years — Surgical ward, bed 12",
      background: "Day 2 after an anterior resection for bowel cancer (laparoscopic, converted to open). History of type 2 diabetes (metformin) and hypertension. Lives with his wife, independent before admission.",
      presentation: "At 0600 you find Graham restless and more confused than at 0200. He reports worsening abdominal pain (6/10, previously 3/10). His abdomen is distended and tender. Urine output has been about 20 mL/hr for the last 3 hours. His wife has just arrived and is asking what is wrong.",
      vitals: [
        { label: "Resp rate", value: "26 /min", flag: true },
        { label: "SpO₂", value: "93% RA", flag: true },
        { label: "Heart rate", value: "118 bpm", flag: true },
        { label: "Blood pressure", value: "96/58", flag: true },
        { label: "Temperature", value: "38.6 °C", flag: true },
        { label: "Consciousness", value: "New confusion", flag: true },
        { label: "Pain", value: "6/10", flag: false },
        { label: "BGL (0200)", value: "9.4 mmol/L", flag: false }
      ]
    },
    targetTerms: [
      { term: "tachycardia", model: "The patient is tachycardic at one hundred and eighteen.", syllables: ["ta","chy","car","di","a"], stress: 2, pos: "noun",
        forms: [{ w: "tachycardic", pos: "adjective", syllables: ["ta","chy","car","dic"], stress: 2 }],
        parts: "tachy- (fast) + cardi (heart) + -ia (condition)", lay: ["fast heart rate","heart is beating fast","heart is racing","heart is very fast","heart is beating very fast","heart beating very fast"],
        collocations: ["sinus tachycardia","tachycardic at"] },
      { term: "tachypnoea", model: "He is tachypnoeic with a respiratory rate of twenty-six.", syllables: ["ta","chyp","noe","a"], stress: 2, pos: "noun",
        forms: [{ w: "tachypnoeic", pos: "adjective", syllables: ["ta","chyp","noe","ic"], stress: 2 }],
        parts: "tachy- (fast) + -pnoea (breathing)", lay: ["breathing fast","fast breathing","breathing quickly"],
        collocations: ["respiratory rate"] },
      { term: "hypotension", model: "He is hypotensive at ninety-six over fifty-eight.", syllables: ["hy","po","ten","sion"], stress: 2, pos: "noun",
        forms: [{ w: "hypotensive", pos: "adjective", syllables: ["hy","po","ten","sive"], stress: 2 }],
        parts: "hypo- (under/low) + tension (pressure)", lay: ["low blood pressure","blood pressure is low","blood pressure has dropped"],
        collocations: ["blood pressure"] },
      { term: "sepsis", model: "I am concerned that Graham has sepsis.", syllables: ["sep","sis"], stress: 0, pos: "noun",
        forms: [{ w: "septic", pos: "adjective", syllables: ["sep","tic"], stress: 0 }],
        parts: "Greek sēpsis (decay)", lay: ["serious infection","the body's reaction to an infection"],
        collocations: ["sepsis pathway","suspected sepsis","signs of sepsis"] },
      { term: "anastomotic leak", model: "He may have an anastomotic leak.", syllables: ["a","nas","to","mo","tic"], stress: 3, pos: "noun phrase", headWord: "anastomotic",
        forms: [{ w: "anastomosis", pos: "noun", syllables: ["a","nas","to","mo","sis"], stress: 3 }],
        parts: "anastomosis (surgical join) + -tic (adjective)", lay: ["leak where the bowel was joined","leak from the join in the bowel"],
        collocations: ["anastomotic leak"] },
      { term: "peritonitis", model: "His abdomen shows signs of peritonitis.", syllables: ["pe","ri","to","ni","tis"], stress: 3, pos: "noun",
        forms: [], parts: "peritone(um) (abdominal lining) + -itis (inflammation)", lay: ["infection of the lining of the abdomen","inflammation of the tummy lining"],
        collocations: ["signs of peritonitis"] },
      { term: "hypoperfusion", model: "Low urine output suggests hypoperfusion.", syllables: ["hy","po","per","fu","sion"], stress: 3, pos: "noun",
        forms: [{ w: "perfusing", pos: "verb", syllables: ["per","fu","sing"], stress: 1 }],
        parts: "hypo- (under) + perfusion (blood flow to tissue)", lay: ["not enough blood getting to the organs"],
        collocations: ["signs of hypoperfusion","tissue perfusion"] },
      { term: "deterioration", model: "This is an acute deterioration.", syllables: ["de","te","ri","o","ra","tion"], stress: 4, pos: "noun",
        forms: [{ w: "deteriorating", pos: "verb", syllables: ["de","te","ri","o","ra","ting"], stress: 1 }],
        parts: "deterior (worse) + -ation (process)", lay: ["getting worse","becoming more unwell"],
        collocations: ["acute deterioration","clinical deterioration","recognise deterioration"] },
      { term: "escalate", model: "I need to escalate my concerns now.", syllables: ["es","ca","late"], stress: 0, pos: "verb",
        forms: [{ w: "escalation", pos: "noun", syllables: ["es","ca","la","tion"], stress: 2 }],
        parts: "escalat(e) + -ion", lay: ["get help","call the doctor"],
        collocations: ["escalate care","escalate my concerns","escalation pathway"] },
      { term: "blood cultures", model: "I will take blood cultures before antibiotics.", syllables: ["cul","tures"], stress: 0, pos: "noun phrase", headWord: "cultures",
        forms: [], parts: "", lay: ["blood tests for infection"], collocations: ["take blood cultures"] },
      { term: "urine output", model: "His urine output is twenty millilitres an hour.", syllables: ["out","put"], stress: 0, pos: "noun phrase", headWord: "output",
        forms: [], parts: "", lay: ["how much he is passing urine"], collocations: ["low urine output","monitor urine output"] },
      { term: "blood pressure", model: "His blood pressure is ninety-six over fifty-eight.", syllables: ["pres","sure"], stress: 0, pos: "noun phrase", headWord: "pressure",
        forms: [], parts: "", lay: [], collocations: [] }
    ],
    questions: [
      { id: "q1", register: "clinical", listener: "Examiner (clinical educator)", timeSec: 180,
        prompt: "You have just completed these observations. What are your immediate priorities, and how would you assess Graham?",
        probe: "Which of these findings worries you most, and why?",
        keyPoints: [
          "Recognises acute deterioration across multiple abnormal vital signs",
          "Uses a systematic ABCDE approach",
          "Applies oxygen per protocol / orders to target SpO₂",
          "Calculates the early warning score and follows its escalation pathway",
          "Stays with the patient and calls for help",
          "Checks BGL given diabetes and new confusion"
        ],
        demo: "First I would stay with Graham and call for help. || His respiratory rate is twenty six, | his heart rate is one hundred and eighteen and his blood | pressure is ninety six over fifty eight. | He is tachycardia@0 and he has new confusion which is very worrying because it can mean he is not perfusing his brain properly and I would also check his blood glucose level. || I would do an ABCDE assessment | and calculate his ^early warning score." },
      { id: "q2", register: "clinical", listener: "Examiner (clinical educator)", timeSec: 180,
        prompt: "What do you think is happening to Graham? Explain your reasoning.",
        probe: "What else could explain these findings?",
        keyPoints: [
          "Identifies probable sepsis (fever, tachycardia, tachypnoea, hypotension, altered mentation)",
          "Links day-2 bowel surgery and abdominal findings to possible anastomotic leak / peritonitis",
          "Recognises signs of hypoperfusion (low urine output, confusion, falling BP)",
          "Considers differentials (bleeding/hypovolaemia, pneumonia/atelectasis, PE)",
          "Explains the pathophysiology connecting cues to the conclusion"
        ],
        demo: "I think Graham has ^sepsis%e>ɪ | because of the fever, | the tachycardia and the low blood pressure. | ~ It could be from an anastomotic leak causing peritonitis. || Other possibilities are ^bleeding | or a pulmonary embolism." },
      { id: "q3", register: "clinical", listener: "Medical officer (phone handover)", timeSec: 180,
        prompt: "Escalate your concerns to the medical officer. Give me your handover as if I am the doctor on the phone.",
        probe: "What exactly are you asking the doctor to do, and by when?",
        keyPoints: [
          "Identify: self, role, ward, patient name and bed",
          "Situation: concise statement of concern",
          "Background: surgery, day 2, relevant history",
          "Assessment: vital signs, early warning score, clinical concern (sepsis)",
          "Recommendation: clear request with timeframe (urgent review / MET call)",
          "Closed-loop: read-back and documentation of escalation"
        ],
        demo: "Hi, | my name is Alex, | I am the registered nurse on surgical ward, bed twelve. || I'm calling about Graham Whitaker, | sixty eight years old. | He is day two after anterior resection. || His heart is ?beating very fast, | his blood pressure is low and he has fever. | I think he has ^sepsis. || Can you please come and review him | within ^thirty minutes?" },
      { id: "q4", register: "clinical", listener: "Examiner (clinical educator)", timeSec: 180,
        prompt: "While waiting for the review, what nursing interventions would you anticipate and carry out?",
        probe: "How will you know whether your interventions are working?",
        keyPoints: [
          "Treats sepsis as time-critical; follows the sepsis pathway",
          "IV access; bloods incl. lactate; blood cultures before antibiotics",
          "Administers IV fluids and antibiotics as ordered",
          "Strict fluid balance; anticipates IDC as ordered",
          "Increases frequency of observations and re-assesses after each intervention",
          "Keeps nil by mouth in anticipation of surgical review",
          "Manages pain and reassures patient"
        ],
        demo: "I would follow the ^sepsis pathway. | I would take blood | cultures before the antibiotics | and give IV ^fluids%uː>ʊ as ordered. | I will monitor his urine output | and do observations every fifteen ^minutes." },
      { id: "q5", register: "lay", listener: "Graham's wife (family member)", timeSec: 180,
        prompt: "Graham's wife asks you what is going on. How do you respond, and which professional standards guide your practice in this situation?",
        probe: "What must you document, and when?",
        keyPoints: [
          "Honest, empathetic, person-centred communication within scope",
          "Involves family appropriately; respects patient's consent and privacy",
          "Links practice to relevant professional standards",
          "Contemporaneous, accurate documentation of assessment, escalation and actions",
          "Reflects on accountability and evaluating outcomes of care"
        ],
        demo: "Mrs Whitaker, | Graham is showing signs of sepsis@1 and possible anastomotic@1 leak, | he is hypotensive and tachypnoeic. | The ^doctor is coming." }
    ]
  },
  {
    id: "hypo-medical",
    title: "Hypoglycaemia on a medical ward",
    unit: "Sample — chronic conditions",
    summary: "An older woman on insulin is found shaky, sweaty and confused mid-morning.",
    readingSec: 90,
    briefing: {
      patient: "Joan Pearce, 79 years — Medical ward, bed 4",
      background: "Admitted 2 days ago with lower-leg cellulitis on IV antibiotics. Type 2 diabetes on basal insulin and mealtime rapid-acting insulin. Mild chronic kidney disease.",
      presentation: "At 1100 Joan is pale, sweaty and shaky. She is drowsy but rousable, and able to answer simple questions. Her breakfast tray shows she ate very little. Her rapid-acting insulin was given at 0730.",
      vitals: [
        { label: "BGL", value: "2.8 mmol/L", flag: true },
        { label: "Heart rate", value: "104 bpm", flag: true },
        { label: "Blood pressure", value: "142/80", flag: false },
        { label: "Resp rate", value: "18 /min", flag: false },
        { label: "SpO₂", value: "97% RA", flag: false },
        { label: "Consciousness", value: "Drowsy, rousable", flag: true }
      ]
    },
    targetTerms: [
      { term: "hypoglycaemia", model: "Joan has hypoglycaemia.", syllables: ["hy","po","gly","cae","mi","a"], stress: 3, pos: "noun",
        forms: [{ w: "hypoglycaemic", pos: "adjective", syllables: ["hy","po","gly","cae","mic"], stress: 3 }],
        parts: "hypo- (low) + glyc (sugar) + -aemia (in the blood)", lay: ["low blood sugar","blood sugar is low","sugar is low"],
        collocations: ["treat hypoglycaemia","hypoglycaemia protocol"] },
      { term: "carbohydrate", model: "Give fifteen grams of fast-acting carbohydrate.", syllables: ["car","bo","hy","drate"], stress: 2, pos: "noun",
        forms: [], parts: "carbo (carbon) + hydrate (water)", lay: ["sugary food or drink"],
        collocations: ["fast-acting carbohydrate","long-acting carbohydrate"] },
      { term: "glucagon", model: "Administer glucagon as ordered.", syllables: ["glu","ca","gon"], stress: 0, pos: "noun", forms: [],
        parts: "gluc (sugar) + -agon (driving)", lay: ["an injection to raise blood sugar"], collocations: ["administer glucagon"] },
      { term: "insulin", model: "Her rapid-acting insulin was given at seven thirty.", syllables: ["in","su","lin"], stress: 0, pos: "noun", forms: [],
        parts: "insula (island — pancreatic islets) + -in", lay: [], collocations: ["rapid-acting insulin","basal insulin","insulin orders"] },
      { term: "diaphoretic", model: "She is pale and diaphoretic.", syllables: ["di","a","pho","re","tic"], stress: 3, pos: "adjective",
        forms: [{ w: "diaphoresis", pos: "noun", syllables: ["di","a","pho","re","sis"], stress: 3 }],
        parts: "dia- (through) + phor (carry) + -etic", lay: ["sweaty","sweating a lot"], collocations: ["pale and diaphoretic"] },
      { term: "renal", model: "Her renal function is reduced.", syllables: ["re","nal"], stress: 0, pos: "adjective", forms: [],
        parts: "ren (kidney) + -al", lay: ["kidneys"], collocations: ["renal function"] }
    ],
    questions: [
      { id: "q1", register: "clinical", listener: "Examiner (clinical educator)", timeSec: 150,
        prompt: "What is your immediate management of Joan?",
        probe: "What would you do differently if she could not swallow safely?",
        keyPoints: [
          "Recognises hypoglycaemia (BGL < 4 mmol/L) as urgent",
          "Stays with patient and calls for help",
          "If conscious and able to swallow: fast-acting carbohydrate per local protocol",
          "Re-checks BGL after ~15 minutes and repeats treatment if still low",
          "Follows with longer-acting carbohydrate once BGL recovers",
          "If unable to swallow: escalate; IV glucose / glucagon as ordered"
        ],
        demo: "Joan's BGL is two point eight so she is ^hypoglycaemic@1. | I would stay with her and give her fifteen grams of fast acting carbohydrate | like juice, | and recheck her BGL after fifteen ^minutes." },
      { id: "q2", register: "clinical", listener: "Examiner (clinical educator)", timeSec: 150,
        prompt: "Why do you think this happened to Joan?",
        probe: "Which of her risk factors is most modifiable?",
        keyPoints: [
          "Mismatch between mealtime insulin and reduced oral intake",
          "Older age and reduced awareness of hypoglycaemia",
          "Kidney disease reducing insulin clearance",
          "Acute illness / infection altering glucose control"
        ],
        demo: "She ate very little ^breakfast | but she still had her ?insulin, | and her kidney disease means the insulin stays ^longer." },
      { id: "q3", register: "clinical", listener: "Examiner (clinical educator)", timeSec: 150,
        prompt: "Once Joan is stable, what follow-up and prevention steps would you take?",
        probe: "Who else in the team would you involve?",
        keyPoints: [
          "Notifies medical officer to review insulin orders",
          "Increases BGL monitoring frequency",
          "Documents event, treatment and response; incident report per policy",
          "Involves dietitian / diabetes educator as appropriate",
          "Educates Joan on recognising hypoglycaemia and matching intake to insulin"
        ],
        demo: "I would notify the ^doctor | to review her insulin, | increase the BGL ^monitoring, | document and complete an incident ^report, | and refer her to the diabetes ^educator." }
    ]
  }
];

/* Nation (2013) — nine aspects of word knowledge, productive (oral) side */
window.IM_NATION = [
  { id: "spoken",   group: "Form",    name: "Spoken form",               q: "Correct word stress on the term, and a clear peak vowel when it is the prominent word?" },
  { id: "written",  group: "Form",    name: "Written form",              q: "Not assessed in oral mode (shown for completeness)." },
  { id: "parts",    group: "Form",    name: "Word parts",                q: "Does the student use the right affixes / word-family member?" },
  { id: "formMean", group: "Meaning", name: "Form and meaning",          q: "Does the student produce the discipline term to express the meaning?" },
  { id: "concept",  group: "Meaning", name: "Concept and referents",     q: "Is the term used for the right concept (e.g. sepsis ≠ infection)?" },
  { id: "assoc",    group: "Meaning", name: "Associations",              q: "Does the student link the term to related concepts?" },
  { id: "gram",     group: "Use",     name: "Grammatical functions",     q: "Is the term used in the right grammatical pattern (e.g. 'he is tachycardic')?" },
  { id: "colloc",   group: "Use",     name: "Collocations",              q: "Does the student use typical word partners (e.g. 'escalate care')?" },
  { id: "constr",   group: "Use",     name: "Constraints on use",        q: "Is the term suited to the listener and register?" }
];
