/**
 * Chatbot engine — pure logic, no database access, so it can be tested by
 * replaying real conversations.
 *
 * decide(state, message) returns the reply and the fields of the lead that
 * changed. chatbot.service.ts loads/saves the lead around it.
 *
 * Design rules (each one fixes a failure seen in real chats):
 *  - A question is always answered, at any point. Collecting name / role /
 *    phone never blocks an answer; the bot asks for the missing detail after
 *    answering, and gives up asking after two tries.
 *  - Words are matched as whole words, never as substrings ("ex" must not
 *    match inside "tutvex").
 *  - A question, a button label or a keyword is never saved as the name.
 *  - "ok", "thanks", "yes" get a short polite reply, not a random answer.
 *  - When nothing matches, the bot says so and offers a human on WhatsApp.
 */

import {
  BotIntent,
  BotLang,
  BotRole,
  chatbotKnowledge,
  OFFLINE_CITIES,
  SUPPORT_PHONE,
  WHATSAPP_LINK,
} from "../data/chatbotKnowledge";

export interface LeadState {
  name?: string;
  role: BotRole;
  phone?: string;
  completed: boolean;
  nameAsks: number;
  roleAsks: number;
  phoneAsks: number;
  fallbackStreak: number;
  lang?: BotLang;
  /** The detail the bot asked for in its last reply ("none" if it asked nothing). */
  lastAsk?: "name" | "role" | "phone" | "none";
}

export interface Decision {
  reply: string;
  patch: Partial<LeadState>;
  /** Intent id, or a flow tag such as "welcome", "ack", "fallback". */
  matched: string;
}

const MAX_ASKS = 2;

/* ===================== TEXT NORMALISATION ===================== */

// Common Hinglish / typing variants → canonical spelling used in the knowledge base.
const SPELLING: Record<string, string> = {
  kease: "kaise", kesse: "kaise", kese: "kaise", kaisee: "kaise", kaisa: "kaise", kaisi: "kaise", kase: "kaise",
  bne: "bane", bano: "bane", banu: "bane", banna: "banna", bnna: "banna", bnana: "banna", banana: "banna",
  h: "hai", hia: "hai", haii: "hai", hain: "hai", he: "hai",
  ky: "kya", kyaa: "kya",
  kyun: "kyu", kyon: "kyu", q: "kyu",
  nhi: "nahi", nahin: "nahi", nai: "nahi", ni: "nahi", nahee: "nahi",
  chiye: "chahiye", chaiye: "chahiye", chhaiye: "chahiye", chahie: "chahiye", chaheye: "chahiye", chahye: "chahiye",
  milegi: "milega", milenge: "milenge", milega: "milega", mil: "mil", milta: "mil", milti: "mil", milte: "mil",
  muje: "mujhe", mujhko: "mujhe", mujko: "mujhe",
  kaha: "kaha", kahan: "kaha", kidhar: "kaha",
  tution: "tuition", tutions: "tuition", tuitions: "tuition", tutuion: "tuition", tuiton: "tuition", tusion: "tuition",
  tutors: "tutor", tutot: "tutor", tutir: "tutor", tuter: "tutor", tutorji: "tutor", tutar: "tutor",
  teachers: "teacher", teacherji: "teacher", techer: "teacher", sir: "sir",
  parents: "parent", guardian: "parent", mother: "parent", father: "parent", mummy: "parent", papa: "parent",
  students: "students", bacche: "bacche", bachche: "bacche", bachhe: "bacche", baccha: "bacche", bachcha: "bacche",
  registation: "registration", registrtion: "registration", regestration: "registration", ragistration: "registration",
  regiter: "register", registar: "register", regester: "register", registered: "registered",
  fess: "fees", fes: "fees", feees: "fees", feez: "fees", phees: "fees",
  payement: "payment", pement: "payment", paymnt: "payment",
  wp: "whatsapp", whatsap: "whatsapp", watsapp: "whatsapp", whatsaap: "whatsapp", whatapp: "whatsapp",
  msg: "msg", massage: "msg", message: "msg",
  adress: "address", addres: "address", adres: "address",
  cant: "cant", cannot: "cant", couldnt: "cant", unable: "unable",
  plateform: "platform", platfrom: "platform",
  kamayenge: "kama", kamaunga: "kama", kamaungi: "kama", kamai: "kamai", kamana: "kama",
  paisa: "paisa", paise: "paise", rupaye: "rupaye", rupay: "rupaye", rs: "rupaye",
  hy: "hi", hii: "hi", hiii: "hi", hlo: "hello", helo: "hello", hlw: "hello", hey: "hi", namaskar: "namaste",
  thanku: "thanks", thankyou: "thanks", thnx: "thanks", thx: "thanks", tnx: "thanks", shukriya: "thanks", dhanyawad: "thanks", dhanyavaad: "thanks",
  okay: "ok", okk: "ok", okkk: "ok", oky: "ok", k: "ok", thik: "theek", thk: "theek", tik: "theek",
  acha: "accha", achha: "accha", achcha: "accha",
  han: "haan", haa: "haan", ha: "haan", hanji: "haan", yess: "yes", yup: "yes", yeah: "yes", ya: "yes",
  plz: "please", pls: "please",
  approved: "approved", aprove: "approve", aproved: "approved", approvel: "approval", aproval: "approval",
  subscrption: "subscription", okey: "ok", oke: "ok", okh: "ok", okhh: "ok", becoming: "become", became: "become", bcome: "become",
  registeration: "registration", fee: "fee", taught: "teach", teaches: "teach", padhau: "padhana", padhaun: "padhana", pdau: "padhana",
  groups: "group", standard: "class", grade: "class", std: "class", teem: "team", taeam: "team", sheher: "city", shahar: "city", sahar: "city",
};

// Devanagari words that matter → Hinglish, so Hindi-script messages also match.
const DEVANAGARI: Record<string, string> = {
  "फीस": "fees", "फ़ीस": "fees", "ट्यूटर": "tutor", "टीचर": "teacher", "शिक्षक": "teacher",
  "चाहिए": "chahiye", "रजिस्ट्रेशन": "registration", "पंजीकरण": "registration", "संपर्क": "contact",
  "नंबर": "number", "डेमो": "demo", "क्लास": "class", "कक्षा": "class", "ट्यूशन": "tuition",
  "छात्र": "student", "स्टूडेंट": "student", "लॉगिन": "login", "पासवर्ड": "password",
  "कैसे": "kaise", "बने": "bane", "बनें": "bane", "नहीं": "nahi", "नमस्ते": "namaste",
  "धन्यवाद": "thanks", "कब": "kab", "कितनी": "kitni", "कितना": "kitna", "मिलेगा": "milega",
  "अप्रूवल": "approval", "ऑनलाइन": "online", "घर": "ghar", "पैसा": "paisa", "पैसे": "paise",
};

// Words too common to count as evidence for an intent.
const STOP = new Set([
  "i", "a", "an", "the", "is", "are", "am", "was", "be", "to", "of", "for", "in", "on", "at", "and", "or", "my", "me",
  "you", "your", "it", "this", "that", "do", "does", "did", "can", "could", "will", "would", "should", "have", "has",
  "with", "as", "by", "from", "we", "us", "our", "there", "any", "some", "please", "tell", "about", "so", "but", "if",
  "hai", "ho", "hu", "hoon", "ka", "ki", "ke", "ko", "se", "me", "mai", "main", "mera", "meri", "mere", "aap", "tum",
  "ye", "yeh", "wo", "woh", "kya", "ji", "bhi", "to", "toh", "aur", "par", "pe", "na", "sir", "mam", "maam", "madam",
  "mujhe", "hum", "humko", "apna", "apni", "kar", "karna", "karo", "karein", "raha", "rahi", "rahe", "tha", "thi",
]);

const GREETING = new Set(["hi", "hello", "namaste", "hola", "good", "morning", "evening", "afternoon", "gm"]);
const ACK = new Set(["ok", "theek", "accha", "hmm", "hm", "great", "nice", "fine", "alright", "sure", "done", "got", "samajh", "gaya", "gayi", "badhiya", "sahi", "cool", "perfect", "wow", "sorry", "oh", "ooo", "oooo", "pakka", "pkka"]);
const THANKS = new Set(["thanks", "thank", "thankyou", "dhanyavad", "tysm", "ty"]);
const YES = new Set(["yes", "haan", "ji", "bilkul", "yep", "sure"]);
const NO = new Set(["no", "nahi", "nope", "na", "mat", "never"]);
const BYE = new Set(["bye", "goodbye", "tata", "alvida", "cya"]);
const RUDE = new Set(["bakwas", "bakbas", "bekar", "bekaar", "faltu", "bhak", "pagal", "stupid", "idiot", "useless", "nonsense", "bewakoof", "ghatiya", "fuck", "mad", "bc", "mc", "rahne"]);
const IDENTITY = /\b(who\s+(are|r)\s+(you|u)|kaun\s+ho|kon\s+ho|(your|ur)\s+name|(aapka|tumhara|apka)\s+na+m|are\s+(you|u)\s+(a\s+)?(bot|robot|human|real|ai))\b/i;
const HOW_ARE_YOU = /\b(how\s+(are|r)\s+(you|u)|kaise\s+ho|kease\s+ho|kaise\s+hain|kya\s+haal)\b/i;
const QUESTION_WORDS = new Set(["what", "how", "when", "where", "why", "who", "which", "kya", "kaise", "kab", "kaha", "kyu", "kaun", "kitna", "kitni", "kitne", "is", "are", "can", "do", "does"]);

export function normalize(raw: string): string[] {
  let text = (raw || "").toLowerCase();
  for (const word in DEVANAGARI) {
    if (text.includes(word)) text = text.split(word).join(" " + DEVANAGARI[word] + " ");
  }
  text = text
    .replace(/['’`]/g, "") // can't → cant, i'm → im
    .replace(/\blog\s+in\b/g, "login")
    .replace(/\bsign\s+in\b/g, "login")
    .replace(/\bsign\s+up\b/g, "signup")
    .replace(/\bwhats\s+app\b/g, "whatsapp")
    .replace(/[^a-z0-9\u0900-\u097f]+/g, " ")
    .trim();
  if (!text) return [];
  return text.split(/\s+/).map((t) => SPELLING[t] ?? t);
}

/* ===================== FUZZY WORD MATCH ===================== */

function editDistanceAtMostOne(a: string, b: string): boolean {
  if (a === b) return true;
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < la && j < lb) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++edits > 1) return false;
    if (la > lb) i++;
    else if (lb > la) j++;
    else {
      i++;
      j++;
    }
  }
  return edits + (la - i) + (lb - j) <= 1;
}

function isPluralOf(plural: string, singular: string): boolean {
  return singular.length >= 3 && (plural === singular + "s" || plural === singular + "es");
}

function sameWord(messageWord: string, knowledgeWord: string): boolean {
  if (messageWord === knowledgeWord) return true;
  if (/\d/.test(messageWord) || /\d/.test(knowledgeWord)) return false;
  if (isPluralOf(messageWord, knowledgeWord) || isPluralOf(knowledgeWord, messageWord)) return true;
  // One typo is tolerated only for longer words, so short words stay exact.
  return (
    messageWord.length >= 6 &&
    knowledgeWord.length >= 6 &&
    editDistanceAtMostOne(messageWord, knowledgeWord)
  );
}

function has(tokens: string[], word: string): boolean {
  return tokens.some((t) => sameWord(t, word));
}

/* ===================== INTENT MATCHING ===================== */

interface Compiled {
  intent: BotIntent;
  phrases: string[][];
  keywords: string[];
  not: string[];
}

const COMPILED: Compiled[] = chatbotKnowledge.map((intent) => ({
  intent,
  phrases: intent.phrases
    .map((p) => {
      const words = normalize(p);
      const kept = words.filter((w) => !STOP.has(w));
      // "tutor for my" must not turn into the single word "tutor".
      return kept.length === 1 && words.length > 1 ? [] : kept;
    })
    .filter((p) => p.length > 0),
  keywords: (intent.keywords || []).map((k) => normalize(k)[0]).filter(Boolean),
  not: (intent.not || []).map((k) => normalize(k)[0]).filter(Boolean),
}));

export const MATCH_THRESHOLD = 2;

export function matchIntent(tokens: string[], role: BotRole): { intent: BotIntent; score: number } | null {
  let best: { intent: BotIntent; score: number } | null = null;
  // "Topic" intents (classes, subjects, cities) only win when nothing more specific matched:
  // "cost of maths tutor for class 8" is a fees question, not a classes question.
  let bestTopic: { intent: BotIntent; score: number } | null = null;

  for (const c of COMPILED) {
    if (c.intent.only && !c.intent.only.includes(role)) continue;
    if (c.not.some((w) => has(tokens, w))) continue;

    let phraseScore = 0;
    for (const phrase of c.phrases) {
      if (phrase.every((w) => has(tokens, w))) {
        // 1 word → 2, 2 words → 4, 3 words → 6 ...
        phraseScore = Math.max(phraseScore, phrase.length * 2);
      }
    }
    let keywordScore = 0;
    for (const k of c.keywords) if (has(tokens, k)) keywordScore += 2;
    keywordScore = Math.min(keywordScore, 4);

    let score = phraseScore + keywordScore;
    if (score === 0) continue;
    if (c.intent.prefer?.includes(role)) score += 1;

    if (c.intent.topic) {
      if (!bestTopic || score > bestTopic.score) bestTopic = { intent: c.intent, score };
    } else if (!best || score > best.score) {
      best = { intent: c.intent, score };
    }
  }

  if (best && best.score >= MATCH_THRESHOLD) return best;
  return bestTopic && bestTopic.score >= MATCH_THRESHOLD ? bestTopic : null;
}

/* ===================== ENTITY EXTRACTION ===================== */

export function extractPhone(raw: string): string | null {
  const digits = (raw || "").replace(/[^\d]/g, " ").replace(/\s+/g, " ");
  // Join groups so "93052 75932" and "+91 9305275932" are both found.
  const compact = digits.replace(/ /g, "");
  const candidates = [compact, ...digits.split(" ")];
  for (let c of candidates) {
    if (c.length === 12 && c.startsWith("91")) c = c.slice(2);
    if (c.length === 11 && c.startsWith("0")) c = c.slice(1);
    if (/^[6-9]\d{9}$/.test(c)) return c;
  }
  return null;
}

export function extractRole(tokens: string[], raw = ""): BotRole | null {
  const t = new Set(tokens);
  const any = (...w: string[]) => w.some((x) => t.has(x));
  const content = tokens.filter((x) => !STOP.has(x));
  const text = " " + tokens.join(" ") + " ";

  if (t.has("parent")) return "parent";

  // Tutor: says they teach / want to teach / want students.
  const teaches =
    any("teach", "teaching", "padhata", "padhati", "padhana", "pgt", "tgt") ||
    /\b(i am|im|i m|main|mai|as) (a |an |ek )?(home |pgt |tgt |private )?(tutor|teacher)\b/.test(text) ||
    /\b(become|tutor|teacher|teaching) (a |as )?(tutor|teacher|job|vacancy|registration|banna|bane)\b/.test(text) ||
    /\b(tutor|teacher) (kaise )?(bane|banna|hu|hoon)\b/.test(text) ||
    /\b(join|apply|register)( \w+)? as (a )?(tutor|teacher)\b/.test(text);
  const asksFor = any("chahiye", "need", "want", "provide", "get", "search", "searching", "available");
  const wantsStudents = asksFor && (t.has("students") || (t.has("student") && !any("tutor", "teacher")));
  if (teaches || wantsStudents) return "tutor";

  // Parent: talks about their child.
  if (any("daughter", "son", "child", "kid", "kids", "beti", "beta", "bacche", "children")) return "parent";

  // A bare role word, e.g. the answer to "Parent, Student or Tutor?".
  if (content.length <= 2) {
    if (any("tutor", "teacher")) return any("chahiye", "need", "find", "want") ? null : "tutor";
    if (any("student", "students", "vidyarthi")) return "student";
  }
  if (/\b(i am|im|i m|main|mai) (a |an |ek )?student\b/.test(text)) return "student";
  return null;
}

const NAME_BLOCK = new Set([
  ...GREETING, ...ACK, ...THANKS, ...YES, ...NO, ...BYE, ...RUDE, ...QUESTION_WORDS,
  "tutor", "teacher", "parent", "student", "students", "admin", "guest", "fees", "fee", "contact", "cashback", "demo",
  "register", "registration", "login", "tuition", "home", "online", "offline", "class", "job", "help", "support",
  "whatsapp", "number", "payment", "refund", "subject", "subjects", "tutvex", "want", "need", "chahiye", "find",
  "become", "name", "naam", "respected", "dear", "love", "pyar", "selection", "interview", "status", "approval",
  "same", "question", "all", "time", "again", "not", "replying", "reply", "answer", "nothing", "something", "anything",
  "here", "now", "later", "wait", "go", "more", "other", "another", "option", "give", "send", "add", "group", "link",
  "means", "rephrase", "mad", "getting", "invalid", "both", "none", "skip", "city", "location", "area", "salary",
  "growth", "fast", "cities", "offline", "sector", "near", "road", "colony", "nagar", "ganj", "class", "maths", "science",
]);

const INTRO_BLOCK = new Set([
  "a", "an", "the", "and", "from", "recently", "unable", "able", "interested", "already", "registered", "also", "new",
  "in", "on", "at", "pgt", "tgt", "very", "really", "just", "still", "sorry", "sure", "ready", "available", "living",
  "doing", "based", "currently", "working", "also", "one", "your", "happy", "confused", "waiting",
]);

const NAME_INTRO = /(?:my name is|my name's|name is|myself|this is|i am|i'm|im|mera naam|mera name|naam hai|naam)\s+([a-z][a-z .]{1,40})/i;

function titleCase(s: string): string {
  return s
    .trim()
    .split(/\s+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(" ");
}

/** A name introduced explicitly: "my name is Rahul", "I'm Lakshmi", "myself Sneha". */
export function extractIntroducedName(raw: string): string | null {
  const m = (raw || "").match(NAME_INTRO);
  if (!m) return null;
  const words = m[1]
    .replace(/[.]/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const kept: string[] = [];
  for (const w of words) {
    const lw = w.toLowerCase();
    // "I am unable to login", "I am planning to register" are not introductions.
    if (NAME_BLOCK.has(SPELLING[lw] ?? lw) || STOP.has(lw) || INTRO_BLOCK.has(lw) || lw.endsWith("ing") || lw.length < 2) break;
    kept.push(w);
    if (kept.length === 3) break;
  }
  return kept.length ? titleCase(kept.join(" ")) : null;
}

/** A bare reply that looks like a name: 1–4 alphabetic words, none of them a known keyword. */
export function looksLikeName(raw: string): string | null {
  const cleaned = (raw || "").trim();
  if (!cleaned || cleaned.length > 40 || /[?\d]/.test(cleaned)) return null;
  const words = cleaned.replace(/[.,!]/g, " ").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0 || words.length > 4) return null;
  for (const w of words) {
    if (!/^[a-zA-Z\u0900-\u097f]+$/.test(w)) return null;
    const lw = w.toLowerCase();
    const canon = SPELLING[lw] ?? lw;
    if (lw.length < 2 || NAME_BLOCK.has(canon) || NAME_BLOCK.has(lw) || STOP.has(canon) || STOP.has(lw)) return null;
    if (OFFLINE_CITIES.includes(lw) || OTHER_CITIES.includes(lw)) return null;
  }
  return titleCase(words.join(" "));
}

interface Context {
  classLabel?: string;
  subject?: string;
  city?: string;
  cityServed?: boolean;
}

const SUBJECT_WORDS = ["maths", "math", "physics", "chemistry", "biology", "science", "english", "hindi", "economics", "accounts", "commerce", "computer", "coding", "sst"];
const OTHER_CITIES = ["delhi", "gurugram", "gurgaon", "jaipur", "jodhpur", "patna", "bhopal", "indore", "mumbai", "pune", "bangalore", "kolkata", "hyderabad", "chennai", "ghaziabad", "faridabad", "dehradun", "ranchi", "gorakhpur", "bareilly", "mathura", "jhansi", "ayodhya"];

export function extractContext(tokens: string[]): Context {
  const ctx: Context = {};
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    const next = tokens[i + 1] || "";
    const ordinal = t.match(/^(\d{1,2})(st|nd|rd|th)$/);
    if ((t === "class" || t === "grade" || t === "std") && /^\d{1,2}/.test(next)) {
      const n = parseInt(next, 10);
      if (n >= 1 && n <= 12) ctx.classLabel = `Class ${n}`;
    } else if (ordinal) {
      const n = parseInt(ordinal[1], 10);
      if (n >= 1 && n <= 12) ctx.classLabel = `Class ${n}`;
    }
    if (!ctx.subject && SUBJECT_WORDS.includes(t)) ctx.subject = t === "math" ? "Maths" : t.toUpperCase() === "SST" ? "SST" : titleCase(t);
    if (!ctx.city && OFFLINE_CITIES.includes(t)) {
      ctx.city = t === "banaras" ? "Varanasi" : t === "allahabad" ? "Prayagraj (Allahabad)" : titleCase(t);
      ctx.cityServed = true;
    } else if (!ctx.city && OTHER_CITIES.includes(t)) {
      ctx.city = titleCase(t);
      ctx.cityServed = false;
    }
  }
  return ctx;
}

/* ===================== LANGUAGE ===================== */

const HINGLISH_HINTS = new Set([
  "kaise", "kya", "hai", "chahiye", "bane", "mujhe", "aap", "apna", "kaha", "kab", "kitna", "kitni", "kitne", "hoga",
  "karein", "karo", "milega", "mil", "tha", "thi", "accha", "nahi", "haan", "ji", "mere", "mera", "kyu", "theek",
  "raha", "rahi", "batao", "bataiye", "namaste", "bacche", "padhai", "padhana", "liye", "hota", "karna", "denge",
]);

export function detectLang(raw: string, tokens: string[], previous?: BotLang): BotLang {
  if (/[\u0900-\u097f]/.test(raw || "")) return "hi";
  if (tokens.some((t) => HINGLISH_HINTS.has(t))) return "hi";
  // Very short messages ("ok", "fees", a phone number) carry no language signal:
  // keep the language the user was already using.
  const meaningful = tokens.filter((t) => !/^\d+$/.test(t));
  if (meaningful.length <= 1 && previous) return previous;
  return "en";
}

/* ===================== REPLY BUILDING ===================== */

const T = (lang: BotLang, en: string, hi: string) => (lang === "hi" ? hi : en);

function answerFor(intent: BotIntent, role: BotRole, lang: BotLang): string {
  const a = intent.byRole?.[role] ?? intent.answers;
  return a[lang] || a.en;
}

function personalise(intent: BotIntent, ctx: Context, lang: BotLang, role: BotRole): string {
  const parts: string[] = [];
  const about = [ctx.classLabel, ctx.subject].filter(Boolean).join(" ");

  if (["fees", "find_tutor", "demo_class", "subjects", "classes_boards"].includes(intent.id) && about && role !== "tutor") {
    parts.push(T(lang, `Yes, we have tutors for ${about}.`, `Haan, ${about} ke liye tutors uplabdh hain.`));
  }
  if (ctx.city && ["cities", "find_tutor", "fees", "tutor_wants_students", "online_offline"].includes(intent.id)) {
    if (ctx.cityServed) {
      parts.push(
        role === "tutor"
          ? T(lang, `We do have student requirements in ${ctx.city}.`, `${ctx.city} me student requirements aati hain.`)
          : T(lang, `Yes, home tuition is available in ${ctx.city}.`, `Haan, ${ctx.city} me home tuition uplabdh hai.`)
      );
    } else {
      parts.push(
        T(
          lang,
          `In ${ctx.city} we currently offer online tuition; for home tuition there, please WhatsApp ${SUPPORT_PHONE} so the team can check availability.`,
          `${ctx.city} me abhi online tuition milta hai; wahan home tuition ke liye WhatsApp ${SUPPORT_PHONE} par poochh lein, team availability check kar legi.`
        )
      );
    }
  }
  return parts.join(" ");
}

function nextPrompt(state: LeadState, lang: BotLang): { text: string; patch: Partial<LeadState> } {
  if (!state.name && state.nameAsks < MAX_ASKS) {
    return { text: T(lang, "May I know your name?", "Aapka naam kya hai?"), patch: { nameAsks: state.nameAsks + 1, lastAsk: "name" } };
  }
  if (state.role === "guest" && state.roleAsks < MAX_ASKS) {
    return {
      text: T(lang, "Are you a Parent, Student or Tutor? I can guide you better.", "Aap Parent hain, Student ya Tutor? Isse main behtar guide kar paunga."),
      patch: { roleAsks: state.roleAsks + 1, lastAsk: "role" },
    };
  }
  if (!state.phone && state.role !== "admin" && state.phoneAsks < MAX_ASKS) {
    return {
      text: T(
        lang,
        "If you share your mobile number, our team can call you back (optional).",
        "Agar aap apna mobile number share karein to hamari team aapko call kar sakti hai (optional)."
      ),
      patch: { phoneAsks: state.phoneAsks + 1, lastAsk: "phone" },
    };
  }
  return { text: "", patch: {} };
}

function menu(role: BotRole, lang: BotLang): string {
  if (role === "tutor") {
    return T(
      lang,
      "You can ask me about:\n• How to register as a tutor\n• Approval / application status\n• How to get students near you\n• Charges and lead credits\n• Login problems",
      "Aap mujhse poochh sakte hain:\n• Tutor registration kaise karein\n• Approval / application status\n• Apne paas ke students kaise milenge\n• Charges aur lead credits\n• Login ki problem"
    );
  }
  if (role === "parent" || role === "student") {
    return T(
      lang,
      "You can ask me about:\n• Finding a home or online tutor\n• Fees and free demo class\n• Classes, subjects and cities\n• Changing a tutor / refund\n• Talking to our team",
      "Aap mujhse poochh sakte hain:\n• Home ya online tutor kaise milega\n• Fees aur free demo class\n• Classes, subjects aur cities\n• Tutor badalna / refund\n• Team se baat karna"
    );
  }
  return T(
    lang,
    "You can ask me about:\n• Finding a home or online tutor\n• Fees and free demo class\n• Becoming a tutor and getting students\n• Login or registration problems\n• Talking to our team",
    "Aap mujhse poochh sakte hain:\n• Home ya online tutor kaise milega\n• Fees aur free demo class\n• Tutor banna aur students paana\n• Login ya registration ki problem\n• Team se baat karna"
  );
}

function join(...parts: string[]): string {
  return parts.filter((p) => p && p.trim()).join("\n\n");
}

/* ===================== MAIN ===================== */

export function decide(state: LeadState | null, message: string): Decision {
  const raw = (message || "").trim();
  const tokens = normalize(raw);
  const isNew = !state;
  const s: LeadState = state
    ? { ...state }
    : { role: "guest", completed: false, nameAsks: 0, roleAsks: 0, phoneAsks: 0, fallbackStreak: 0 };
  const patch: Partial<LeadState> = {};
  const apply = (p: Partial<LeadState>) => {
    Object.assign(patch, p);
    Object.assign(s, p);
  };

  const lang = detectLang(raw, tokens, s.lang);
  if (lang !== s.lang) apply({ lang });

  // What the bot asked for in its previous reply.
  const expecting: "name" | "role" | "phone" | null =
    !isNew && s.lastAsk && s.lastAsk !== "none" ? s.lastAsk : null;
  // Cleared here; set again below only if this reply asks for something.
  if (s.lastAsk && s.lastAsk !== "none") apply({ lastAsk: "none" });

  /* ---------- 1. Pick up details the user volunteers ---------- */
  const learned: string[] = [];

  const phone = extractPhone(raw);
  if (phone && !s.phone) {
    apply({ phone, completed: true });
    learned.push("phone");
  }

  const role = extractRole(tokens, raw);
  if (role && s.role === "guest") {
    apply({ role });
    learned.push("role");
  }

  const introduced = extractIntroducedName(raw);
  if (introduced && !s.name) {
    apply({ name: introduced });
    learned.push("name");
  }

  /* ---------- 2. Classify the message ---------- */
  const content = tokens.filter((t) => !STOP.has(t));
  const onlyFrom = (set: Set<string>) => content.length > 0 && content.every((t) => set.has(t));
  const empty = tokens.length === 0;
  const isGreeting = !empty && tokens.every((t) => GREETING.has(t) || STOP.has(t)) && tokens.some((t) => GREETING.has(t));
  const PHONE_WORDS = ["number", "mobile", "phone", "contact", "whatsapp", "call", "no"];
  const matchTokens = learned.includes("phone")
    ? tokens.filter((t) => !/^\d+$/.test(t) && !PHONE_WORDS.includes(t))
    : tokens;
  const hit = empty || isGreeting ? null : matchIntent(matchTokens, s.role);
  const isQuestion = !!hit || raw.includes("?") || tokens.some((t) => QUESTION_WORDS.has(t));

  /* ---------- 3. First contact ---------- */
  if (isNew && !hit) {
    if (!s.name) apply({ nameAsks: 1, lastAsk: "name" });
    const hello = s.name
      ? T(lang, `👋 Hello ${s.name}! Welcome to Tutvex.`, `👋 Namaste ${s.name}! Tutvex me aapka swagat hai.`)
      : T(lang, "👋 Hello! Welcome to Tutvex.", "👋 Namaste! Tutvex me aapka swagat hai.");
    const ask = s.name
      ? nextPrompt(s, lang)
      : { text: T(lang, "May I know your name?", "Aapka naam kya hai?"), patch: {} as Partial<LeadState> };
    apply(ask.patch);
    return {
      reply: join(
        hello,
        T(lang, "I can help you find a tutor, or join us as a tutor.", "Main tutor dhoondhne ya tutor banne me aapki madad kar sakta hoon."),
        ask.text
      ),
      patch,
      matched: "welcome",
    };
  }

  /* ---------- 4. A real question: always answer it ---------- */
  if (!hit && IDENTITY.test(raw)) {
    const me = chatbotKnowledge.find((i) => i.id === "bot_identity");
    if (me) {
      apply({ fallbackStreak: 0 });
      return { reply: answerFor(me, s.role, lang), patch, matched: "bot_identity" };
    }
  }
  if (!hit && HOW_ARE_YOU.test(raw)) {
    return {
      reply: T(lang, "I am doing well, thank you! 😊 How can I help you today?", "Main theek hoon, dhanyavaad! 😊 Bataiye, kya madad karun?"),
      patch,
      matched: "smalltalk",
    };
  }
  // A guest who says only "tuition chahiye" could be a parent or a tutor: ask.
  if (s.role === "guest" && tokens.includes("tuition") && (!hit || hit.intent.id === "find_tutor") && !tokens.includes("tutor") && !tokens.includes("teacher")) {
    apply({ fallbackStreak: 0, roleAsks: s.roleAsks + 1, lastAsk: "role" });
    return {
      reply: T(
        lang,
        "Happy to help! Please tell me which one fits you:\n👨‍👩‍👧 Parent / Student — you need a tutor\n👩‍🏫 Tutor — you want students to teach",
        "Zaroor madad karunga! Bas yeh bata dijiye:\n👨‍👩‍👧 Parent / Student — aapko tutor chahiye\n👩‍🏫 Tutor — aapko padhane ke liye students chahiye"
      ),
      patch,
      matched: "clarify_tuition",
    };
  }
  if (hit) {
    // A tutor asking for "home tuition" wants students, not a tutor.
    let intent = hit.intent;
    if (intent.id === "find_tutor" && s.role === "tutor") {
      intent = chatbotKnowledge.find((i) => i.id === "tutor_wants_students") || intent;
    }
    const ctx = extractContext(tokens);
    apply({ fallbackStreak: 0 });
    const ask = nextPrompt(s, lang);
    apply(ask.patch);
    return {
      reply: join(personalise(intent, ctx, lang, s.role), answerFor(intent, s.role, lang), ask.text),
      patch,
      matched: intent.id,
    };
  }

  /* ---------- 5. Replies to what the bot asked ---------- */
  // Also accepted a little later than asked: people often answer a question first.
  if (!s.name && (expecting === "name" || s.nameAsks > 0)) {
    const name = looksLikeName(raw);
    if (name) {
      apply({ name });
      learned.push("name");
    }
  }

  if (expecting === "phone" && !s.phone && !learned.includes("phone")) {
    const refused = onlyFrom(NO) || tokens.includes("kyu") || tokens.includes("why") || (tokens.includes("nahi") && content.length <= 3);
    const triedNumber = /\d{3,}/.test(raw) && raw.replace(/[^a-z]/gi, "").length <= 12;
    if (triedNumber && s.phoneAsks < MAX_ASKS) {
      apply({ phoneAsks: s.phoneAsks + 1, lastAsk: "phone" });
      return {
        reply: T(lang, "That number does not look complete. Please send your 10-digit mobile number, or type \"skip\".", "Yeh number poora nahi lag raha. Kripya 10 digit ka mobile number bhejein, ya \"skip\" likhein."),
        patch,
        matched: "phone_retry",
      };
    }
    if (refused || tokens.includes("skip") || triedNumber) {
      apply({ phoneAsks: MAX_ASKS + 1 });
      return {
        reply: join(
          T(lang, "No problem — sharing your number is optional. We only use it so our team can call you back.", "Koi baat nahi — number dena optional hai. Yeh sirf isliye hai ki team aapko call kar sake."),
          T(lang, "What would you like to know?", "Aap kya jaanna chahte hain?")
        ),
        patch,
        matched: "phone_skipped",
      };
    }
  }

  if (expecting && expecting !== "phone" && (tokens.includes("skip") || (expecting === "name" && onlyFrom(NO)))) {
    apply(expecting === "name" ? { nameAsks: MAX_ASKS } : { roleAsks: MAX_ASKS });
    return {
      reply: join(T(lang, "No problem!", "Koi baat nahi!"), menu(s.role, lang)),
      patch,
      matched: "skipped",
    };
  }

  if (learned.length > 0) {
    apply({ fallbackStreak: 0 });
    const ask = nextPrompt(s, lang);
    apply(ask.patch);
    let thanks: string;
    if (learned.includes("phone")) {
      thanks = T(lang, "✅ Thank you! Our team can now reach you if needed.", "✅ Dhanyavaad! Zaroorat padne par hamari team aapse sampark kar legi.");
    } else if (learned.includes("name")) {
      thanks = T(lang, `Nice to meet you, ${s.name}! 😊`, `Aapse milkar accha laga, ${s.name}! 😊`);
    } else {
      thanks = T(lang, "Got it, thanks!", "Theek hai, dhanyavaad!");
    }
    const tail = ask.text || menu(s.role, lang);
    return { reply: join(thanks, tail), patch, matched: "details" };
  }

  // "I am a tutor" / "Parents" when a role is already stored: the user is correcting it.
  if (role && content.length <= 3) {
    if (role !== s.role) apply({ role });
    apply({ fallbackStreak: 0 });
    const ask = nextPrompt(s, lang);
    apply(ask.patch);
    return { reply: join(T(lang, "Got it, thanks!", "Theek hai, dhanyavaad!"), menu(s.role, lang), ask.text), patch, matched: "role_set" };
  }

  /* ---------- 6. Small talk ---------- */
  if (empty || isGreeting) {
    const ask = nextPrompt(s, lang);
    apply(ask.patch);
    const hello = s.name ? T(lang, `😊 Hello ${s.name}!`, `😊 Namaste ${s.name}!`) : T(lang, "😊 Hello!", "😊 Namaste!");
    return { reply: join(hello, ask.text || T(lang, "How can I help you today?", "Main aapki kya madad kar sakta hoon?")), patch, matched: "greeting" };
  }

  if (onlyFrom(THANKS) || (tokens.some((t) => THANKS.has(t)) && content.length <= 3)) {
    return {
      reply: T(lang, "You're welcome! 😊 If you need anything else, just ask.", "Aapka swagat hai! 😊 Kuch aur poochhna ho to bataiye."),
      patch,
      matched: "thanks",
    };
  }
  if (onlyFrom(BYE)) {
    return { reply: T(lang, "Goodbye! 👋 Have a great day.", "Alvida! 👋 Aapka din shubh ho."), patch, matched: "bye" };
  }
  if (tokens.some((t) => RUDE.has(t)) && content.length <= 6) {
    apply({ fallbackStreak: 0 });
    return {
      reply: T(
        lang,
        `Sorry that my answers were not helpful 🙏. Please message our team directly on WhatsApp ${SUPPORT_PHONE} (${WHATSAPP_LINK}) — a person will help you.`,
        `Maaf kijiye, mere jawab kaam nahi aaye 🙏. Kripya seedha team ko WhatsApp ${SUPPORT_PHONE} (${WHATSAPP_LINK}) par message karein — ek vyakti aapki madad karega.`
      ),
      patch,
      matched: "apology",
    };
  }
  if (onlyFrom(ACK) || onlyFrom(YES) || onlyFrom(new Set([...ACK, ...YES]))) {
    const ask = nextPrompt(s, lang);
    apply(ask.patch);
    return {
      reply: join("👍", ask.text || T(lang, "Is there anything else I can help you with?", "Kya main aur kisi cheez me madad kar sakta hoon?")),
      patch,
      matched: "ack",
    };
  }
  if (onlyFrom(NO)) {
    return {
      reply: T(lang, "Alright! If you need anything later, I am here. 😊", "Theek hai! Baad me kuch chahiye ho to main yahin hoon. 😊"),
      patch,
      matched: "no",
    };
  }

  /* ---------- 7. The bot asked for the role and still does not know it ---------- */
  if (expecting === "role" && s.role === "guest" && !isQuestion && s.roleAsks < MAX_ASKS) {
    apply({ roleAsks: s.roleAsks + 1, lastAsk: "role" });
    return {
      reply: T(lang, "Please choose one: Parent, Student or Tutor.", "Kripya ek chunein: Parent, Student ya Tutor."),
      patch,
      matched: "role_retry",
    };
  }

  /* ---------- 8. Nothing matched ---------- */
  const streak = s.fallbackStreak + 1;
  apply({ fallbackStreak: streak });
  if (streak >= 2) {
    return {
      reply: T(
        lang,
        `I am not able to answer that properly. Our team can help you directly:\n💬 WhatsApp: ${WHATSAPP_LINK}\n📞 ${SUPPORT_PHONE}`,
        `Main iska sahi jawab nahi de paa raha. Hamari team seedha madad karegi:\n💬 WhatsApp: ${WHATSAPP_LINK}\n📞 ${SUPPORT_PHONE}`
      ),
      patch,
      matched: "handoff",
    };
  }
  return {
    reply: join(T(lang, "Sorry, I did not understand that.", "Maaf kijiye, main yeh samajh nahi paya."), menu(s.role, lang)),
    patch,
    matched: "fallback",
  };
}
