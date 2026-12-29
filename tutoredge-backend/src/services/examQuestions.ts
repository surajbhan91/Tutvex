// Turns the questions a tutor types in the app into GIFT text, the import format Moodle reads.
// Nothing here talks to Moodle; it only validates and writes text.

export type QuestionKind = "single" | "multiple" | "truefalse" | "number" | "written";

export interface TestQuestion {
  kind: QuestionKind;
  text: string;
  marks: number;
  /** single / multiple */
  options?: { text: string; correct: boolean }[];
  /** truefalse */
  answerTrue?: boolean;
  /** number */
  answerNumber?: number;
  tolerance?: number;
}

export const MAX_QUESTIONS = 100;

/** GIFT gives these characters a meaning, so in a tutor's own words they are escaped. */
export function escapeGift(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/\\/g, "\\\\")
    .replace(/([~=#{}:])/g, "\\$1")
    // a blank line would end the question; a line break inside one is written as \n
    .replace(/\n+/g, "\\n")
    .trim();
}

function clean(value: unknown, max: number): string {
  return typeof value === "string" ? value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, max) : "";
}

/** Checks one question as sent by the app. Returns the clean question, or a message for the tutor. */
export function readQuestion(raw: any, number: number): TestQuestion | string {
  const where = `Question ${number}`;
  const kind = raw?.kind as QuestionKind;
  if (!["single", "multiple", "truefalse", "number", "written"].includes(kind)) return `${where}: choose a question type.`;
  const text = clean(raw?.text, 2000);
  if (text.length < 3) return `${where}: write the question.`;
  const marks = Number(raw?.marks);
  if (!Number.isFinite(marks) || marks < 0.25 || marks > 100) return `${where}: marks must be between 0.25 and 100.`;
  const question: TestQuestion = { kind, text, marks: Math.round(marks * 100) / 100 };

  if (kind === "single" || kind === "multiple") {
    const options = (Array.isArray(raw?.options) ? raw.options : [])
      .map((o: any) => ({ text: clean(o?.text, 500), correct: o?.correct === true }))
      .filter((o: { text: string }) => o.text !== "");
    if (options.length < 2 || options.length > 8) return `${where}: give 2 to 8 options.`;
    if (new Set(options.map((o: { text: string }) => o.text.toLowerCase())).size !== options.length) return `${where}: two options are the same.`;
    const right = options.filter((o: { correct: boolean }) => o.correct).length;
    if (kind === "single" && right !== 1) return `${where}: mark exactly one option as correct.`;
    if (kind === "multiple" && (right < 1 || right === options.length)) return `${where}: mark the correct options, and leave at least one wrong.`;
    question.options = options;
  } else if (kind === "truefalse") {
    if (typeof raw?.answerTrue !== "boolean") return `${where}: choose True or False.`;
    question.answerTrue = raw.answerTrue;
  } else if (kind === "number") {
    const answer = Number(raw?.answerNumber);
    if (raw?.answerNumber === null || raw?.answerNumber === undefined || raw?.answerNumber === "" || !Number.isFinite(answer)) return `${where}: give the correct number.`;
    const tolerance = raw?.tolerance === undefined || raw?.tolerance === null || raw?.tolerance === "" ? 0 : Number(raw.tolerance);
    if (!Number.isFinite(tolerance) || tolerance < 0) return `${where}: the allowed difference cannot be negative.`;
    question.answerNumber = answer;
    question.tolerance = tolerance;
  }
  return question;
}

function plainNumber(n: number): string {
  // No exponent form: GIFT reads "1e-7" badly.
  return Number.isInteger(n) ? String(n) : n.toFixed(8).replace(/0+$/, "").replace(/\.$/, "");
}

/** One question in GIFT. [plain] keeps the tutor's text as typed (no HTML). */
export function toGift(question: TestQuestion, number: number): string {
  const head = `::Q${number}::[plain]${escapeGift(question.text)} `;
  switch (question.kind) {
    case "single":
      return head + "{" + question.options!.map((o) => `${o.correct ? "=" : "~"}${escapeGift(o.text)}`).join(" ") + "}";
    case "multiple": {
      const right = question.options!.filter((o) => o.correct).length;
      const share = Math.round((100 / right) * 100000) / 100000;
      // A wrong tick takes away as much as a right one gives, so ticking everything earns nothing.
      return head + "{" + question.options!.map((o) => `~%${o.correct ? "" : "-"}${share}%${escapeGift(o.text)}`).join(" ") + "}";
    }
    case "truefalse":
      return head + (question.answerTrue ? "{TRUE}" : "{FALSE}");
    case "number":
      return head + `{#${plainNumber(question.answerNumber!)}:${plainNumber(question.tolerance || 0)}}`;
    case "written":
      return head + "{}";
  }
}

export function toGiftFile(questions: TestQuestion[]): string {
  return questions.map((q, i) => toGift(q, i + 1)).join("\n\n") + "\n";
}
