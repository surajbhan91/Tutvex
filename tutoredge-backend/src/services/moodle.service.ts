import crypto from "crypto";

// Talks to the self-hosted Moodle (the examination engine). Only this file ever sees Moodle tokens:
// the apps and the website talk to this backend, never to Moodle's web services.
//
// Settings (optional, so the rest of the API still boots without them):
//   MOODLE_URL    address of the Moodle site, e.g. https://exam.tutvex.com
//   MOODLE_TOKEN  token of the "Tutvex backend" service account (made by moodle-plugin/setup/setup_service.php)
//
// People are matched by Moodle's "ID number" field, which holds "tutvex-<kind>-<Tutvex id>".
// That keeps the link in Moodle itself, so nothing is added to the Tutvex database for it.

export type MoodleKind = "student" | "tutor";

export class MoodleError extends Error {
  constructor(message: string, public code = "moodle_error") {
    super(message);
  }
}

function settings() {
  return {
    url: (process.env.MOODLE_URL || "").trim().replace(/\/+$/, ""),
    token: (process.env.MOODLE_TOKEN || "").trim(),
  };
}

export function isMoodleConfigured(): boolean {
  const s = settings();
  return !!(s.url && s.token);
}

export function moodleUrl(): string {
  return settings().url;
}

/** Moodle's REST format for nested values: users[0][username]=... */
function flatten(value: unknown, prefix: string, out: URLSearchParams) {
  if (value === undefined || value === null) return;
  if (Array.isArray(value)) {
    value.forEach((item, index) => flatten(item, `${prefix}[${index}]`, out));
  } else if (typeof value === "object") {
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) flatten(item, prefix ? `${prefix}[${key}]` : key, out);
  } else {
    out.append(prefix, typeof value === "boolean" ? (value ? "1" : "0") : String(value));
  }
}

/** Calls one Moodle web service function. Uses the backend's own token unless a person's token is given. */
export async function moodleCall<T = any>(fn: string, params: Record<string, unknown> = {}, userToken?: string): Promise<T> {
  const s = settings();
  if (!s.url || !s.token) throw new MoodleError("The examination system is not set up on this server.", "not_configured");
  const body = new URLSearchParams();
  body.append("wstoken", userToken || s.token);
  body.append("wsfunction", fn);
  body.append("moodlewsrestformat", "json");
  flatten(params, "", body);

  let response: Response;
  try {
    response = await fetch(`${s.url}/webservice/rest/server.php`, { method: "POST", body, signal: AbortSignal.timeout(20_000) });
  } catch {
    throw new MoodleError("The examination system did not answer. Please try again.", "unreachable");
  }
  const text = await response.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    throw new MoodleError("The examination system sent an answer that could not be read.", "bad_answer");
  }
  if (data && typeof data === "object" && !Array.isArray(data) && data.exception) {
    throw new MoodleError(String(data.message || "The examination system refused the request."), String(data.errorcode || "moodle_error"));
  }
  return data as T;
}

export interface MoodlePerson {
  kind: MoodleKind;
  tutvexId: string;
  fullName: string;
}

function idNumber(kind: MoodleKind, tutvexId: string) {
  return `tutvex-${kind}-${tutvexId}`;
}

function splitName(fullName: string): { first: string; last: string } {
  const parts = fullName.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  if (parts.length === 0) return { first: "Tutvex", last: "User" };
  // Moodle needs both names; a single-word name is repeated as a dot so lists still read naturally.
  if (parts.length === 1) return { first: parts[0].slice(0, 100), last: "." };
  return { first: parts.slice(0, -1).join(" ").slice(0, 100), last: parts[parts.length - 1].slice(0, 100) };
}

/**
 * Returns the Moodle user id for a Tutvex student or tutor, creating the Moodle account the first
 * time. The account has a random password nobody knows: people enter Moodle only through Tutvex.
 */
export async function ensureMoodleUser(person: MoodlePerson): Promise<number> {
  const idnumber = idNumber(person.kind, person.tutvexId);
  const found = await moodleCall<any[]>("core_user_get_users_by_field", { field: "idnumber", values: [idnumber] });
  const { first, last } = splitName(person.fullName);
  if (Array.isArray(found) && found.length > 0) {
    const user = found[0];
    if (user.firstname !== first || user.lastname !== last) {
      await moodleCall("core_user_update_users", { users: [{ id: user.id, firstname: first, lastname: last }] });
    }
    return Number(user.id);
  }
  const username = `${person.kind === "tutor" ? "tt" : "ts"}_${person.tutvexId}`.toLowerCase();
  const created = await moodleCall<any[]>("core_user_create_users", {
    users: [
      {
        username,
        auth: "manual",
        password: `Aa1!${crypto.randomBytes(24).toString("hex")}`,
        firstname: first,
        lastname: last,
        // A placeholder that receives nothing: real addresses stay in Tutvex, and Moodle sends no mail to it.
        email: `${username}@users.tutvex.invalid`,
        idnumber,
        maildisplay: 0,
      },
    ],
  });
  const id = Array.isArray(created) && created[0] ? Number(created[0].id) : 0;
  if (!id) throw new MoodleError("Could not create the examination account.", "create_failed");
  return id;
}

/** A token to act as one person. It never leaves this server. */
export async function moodleUserToken(moodleUserId: number): Promise<string> {
  const result = await moodleCall<{ token: string }>("local_tutvex_get_user_token", { userid: moodleUserId });
  if (!result?.token) throw new MoodleError("Could not open the examination session.", "token_failed");
  return result.token;
}

/** A link that signs one person in to Moodle once, valid for a minute. */
export async function moodleLoginUrl(moodleUserId: number, wantsUrl = ""): Promise<{ url: string; expires: number }> {
  const result = await moodleCall<{ url: string; expires: number }>("local_tutvex_create_login_url", { userid: moodleUserId, wantsurl: wantsUrl });
  if (!result?.url) throw new MoodleError("Could not open the examination site.", "login_failed");
  return result;
}

// Standard role ids of a Moodle site (checked on the Tutvex installation).
const ROLE_TEACHER = 3; // "editingteacher": may build tests in the course
const ROLE_STUDENT = 5;

// What has already been checked in Moodle since this process started, so a screen refresh costs no extra calls.
const knownCourses = new Map<string, number>();
const knownEnrolments = new Set<string>();

async function enrol(moodleUserId: number, courseId: number, roleId: number) {
  const key = `${courseId}:${moodleUserId}:${roleId}`;
  if (knownEnrolments.has(key)) return;
  await moodleCall("enrol_manual_enrol_users", { enrolments: [{ roleid: roleId, userid: moodleUserId, courseid: courseId }] });
  knownEnrolments.add(key);
}

/**
 * Every tutor has one Moodle course that holds their tests. Returns its id, creating it and making
 * the tutor its teacher the first time.
 */
export async function ensureTutorCourse(tutorId: string, tutorName: string, tutorMoodleId: number): Promise<number> {
  const shortname = `tutvex-tutor-${tutorId}`;
  let courseId = knownCourses.get(shortname) || 0;
  if (!courseId) {
    const found = await moodleCall<{ courses: any[] }>("core_course_get_courses_by_field", { field: "shortname", value: shortname });
    courseId = Number(found?.courses?.[0]?.id) || 0;
  }
  if (!courseId) {
    const name = tutorName.replace(/\s+/g, " ").trim().slice(0, 80) || "Tutor";
    const created = await moodleCall<any[]>("core_course_create_courses", {
      courses: [{ fullname: `${name}: tests and exams`, shortname, idnumber: shortname, categoryid: 1, format: "topics", numsections: 1, visible: 1 }],
    });
    courseId = Array.isArray(created) && created[0] ? Number(created[0].id) : 0;
    if (!courseId) throw new MoodleError("Could not create the tutor's test area.", "course_failed");
  }
  knownCourses.set(shortname, courseId);
  await enrol(tutorMoodleId, courseId, ROLE_TEACHER);
  return courseId;
}

/** Puts a student into a tutor's course so the tutor's tests reach them. */
export async function enrolStudent(studentMoodleId: number, courseId: number) {
  await enrol(studentMoodleId, courseId, ROLE_STUDENT);
}
