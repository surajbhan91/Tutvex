import { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import crypto from "crypto";
import { Types } from "mongoose";
import { authMiddleware, roleMiddleware } from "../middlewares/auth";
import ParentRequest from "../models/ParentRequest";
import Student from "../models/Student";
import { MAX_QUESTIONS, TestQuestion, readQuestion, toGiftFile } from "../services/examQuestions";
import User from "../models/User";
import {
  MoodleError,
  enrolStudent,
  ensureMoodleUser,
  ensureTutorCourse,
  isMoodleConfigured,
  moodleCall,
  moodleLoginUrl,
  moodleUserToken,
} from "../services/moodle.service";

// Examinations (Moodle behind this backend).
//
// Tutvex stays the only place people sign in. This file decides who a caller is in Moodle:
//   tutor  : their own Moodle account
//   parent : one Moodle account per child (there is no student login in Tutvex; the parent
//            account acts for the child, exactly as for live classes), chosen by studentId and
//            only if that child belongs to the caller
// Moodle tokens are never sent to a client.

type Caller = { id: string; role: "tutor" | "parent" | "admin" };

function caller(req: FastifyRequest): Caller {
  return (req as any).user as Caller;
}

function fail(reply: FastifyReply, status: number, message: string) {
  return reply.status(status).send({ success: false, message });
}

function moodleFailure(reply: FastifyReply, req: FastifyRequest, error: unknown) {
  if (error instanceof MoodleError) {
    req.log.warn({ code: error.code }, "moodle request failed");
    const status = error.code === "not_configured" ? 503 : 502;
    const message = error.code === "not_configured" || error.code === "unreachable" || error.code === "bad_answer"
      ? error.message
      : "The examination system could not complete this. Please try again.";
    return fail(reply, status, message);
  }
  req.log.error(error);
  return fail(reply, 500, "Something went wrong. Please try again.");
}

const cleanName = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");

/**
 * Many assigned children exist only as a name on the parent's request, with no student profile.
 * Such a child gets a steady id made from the parent and the name, so the tutor's tests reach them too.
 */
function namedChildId(parentId: unknown, name: unknown): string {
  const hash = crypto.createHash("sha1").update(cleanName(name).toLowerCase()).digest("hex").slice(0, 12);
  return `n${String(parentId)}x${hash}`;
}
const NAMED_CHILD = /^n([0-9a-f]{24})x[0-9a-f]{12}$/;

/** A parent's children who can take tests: student profiles, then assigned children known only by name. */
async function childrenOf(parentId: string): Promise<{ id: string; name: string; classGrade: string; profile: boolean }[]> {
  const profiles = (await Student.find({ parent_id: parentId }).select("full_name class").lean()) as any[];
  const list = profiles.map((s) => ({ id: String(s._id), name: s.full_name || "Student", classGrade: s.class || "", profile: true }));
  const links = (await ParentRequest.find({ parent: parentId, status: "assigned", tutor: { $ne: null }, student: null }).select("studentName").lean()) as any[];
  for (const link of links) {
    const name = cleanName(link.studentName);
    if (!name || list.some((c) => sameName(c.name, name))) continue;
    list.push({ id: namedChildId(parentId, name), name, classGrade: "", profile: false });
  }
  return list;
}

/** Works out which Moodle person the caller is acting as, after checking they may. */
async function resolvePerson(who: Caller, studentId: unknown): Promise<{ kind: "tutor" | "student"; tutvexId: string; fullName: string } | { error: string; status: number }> {
  if (who.role === "tutor") {
    if (!Types.ObjectId.isValid(who.id)) return { error: "Account not found.", status: 404 };
    const tutor = await User.findOne({ _id: who.id, role: "tutor" }).select("fullName").lean();
    if (!tutor) return { error: "Account not found.", status: 404 };
    return { kind: "tutor", tutvexId: String(who.id), fullName: (tutor as any).fullName || "Tutor" };
  }
  if (who.role === "parent") {
    if (typeof studentId === "string" && NAMED_CHILD.test(studentId)) {
      // Only this parent's own assigned child: the id is rebuilt from their requests, never trusted as sent.
      const child = (await childrenOf(String(who.id))).find((c) => !c.profile && c.id === studentId);
      if (!child) return { error: "Student not found.", status: 404 };
      return { kind: "student", tutvexId: child.id, fullName: child.name };
    }
    if (typeof studentId !== "string" || !Types.ObjectId.isValid(studentId)) return { error: "Choose a student.", status: 400 };
    const student = await Student.findOne({ _id: studentId, parent_id: who.id }).select("full_name").lean();
    if (!student) return { error: "Student not found.", status: 404 };
    return { kind: "student", tutvexId: String(studentId), fullName: (student as any).full_name || "Student" };
  }
  return { error: "Not available for this account.", status: 403 };
}


function iso(seconds: unknown): string | null {
  const n = Number(seconds);
  return n > 0 ? new Date(n * 1000).toISOString() : null;
}

function plain(html: unknown, max: number): string {
  return typeof html === "string"
    ? html.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/\s+/g, " ").trim().slice(0, max)
    : "";
}

/** A tutor's Moodle account and course, made on first use. */
async function tutorSpace(tutorId: string): Promise<{ moodleId: number; courseId: number; name: string } | null> {
  if (!Types.ObjectId.isValid(tutorId)) return null;
  const tutor = await User.findOne({ _id: tutorId, role: "tutor" }).select("fullName").lean();
  if (!tutor) return null;
  const name = (tutor as any).fullName || "Tutor";
  const moodleId = await ensureMoodleUser({ kind: "tutor", tutvexId: String(tutorId), fullName: name });
  const courseId = await ensureTutorCourse(String(tutorId), name, moodleId);
  return { moodleId, courseId, name };
}

/** One test as the apps show it. Marks are scaled to the test's maximum, the way Moodle reports them. */
function shapeTest(quiz: any, attempts: any[], tutorName: string, kind: "test" | "exam" = "test") {
  const now = Date.now() / 1000;
  const maxGrade = Number(quiz.grade) || 0;
  const rawMax = Number(quiz.sumgrades) || 0;
  const scaled = (raw: unknown) => (raw === null || raw === undefined || !rawMax ? null : Math.round((Number(raw) / rawMax) * maxGrade * 100) / 100);
  const list = attempts
    .map((a) => ({
      id: Number(a.id),
      number: Number(a.attempt),
      state: String(a.state || ""),
      startedAt: iso(a.timestart),
      finishedAt: iso(a.timefinish),
      // null while the tutor has not released marks
      marks: a.state === "finished" ? scaled(a.sumgrades) : null,
    }))
    .sort((a, b) => b.number - a.number);
  const finished = list.filter((a) => a.state === "finished");
  const inProgress = list.find((a) => a.state === "inprogress" || a.state === "overdue") || null;
  const allowed = Number(quiz.attempts) || 0; // 0 = unlimited
  const opens = Number(quiz.timeopen) || 0;
  const closes = Number(quiz.timeclose) || 0;
  let status: "upcoming" | "in_progress" | "available" | "completed" | "closed";
  if (inProgress) status = "in_progress";
  else if (opens && now < opens) status = "upcoming";
  else if (closes && now > closes) status = finished.length ? "completed" : "closed";
  else if (allowed && list.length >= allowed) status = "completed";
  else status = "available";
  const marks = finished.map((a) => a.marks).filter((m): m is number => m !== null);
  return {
    id: Number(quiz.id),
    moduleId: Number(quiz.coursemodule),
    name: String(quiz.name || "Test"),
    kind,
    description: plain(quiz.intro, 400),
    tutorName,
    opensAt: iso(opens),
    closesAt: iso(closes),
    timeLimitMinutes: quiz.timelimit ? Math.round(Number(quiz.timelimit) / 60) : null,
    attemptsAllowed: allowed || null,
    attemptsUsed: list.length,
    canRetake: status === "available" && finished.length > 0,
    maxMarks: maxGrade,
    bestMarks: marks.length ? Math.max(...marks) : null,
    resultsHidden: finished.length > 0 && marks.length === 0,
    hasQuestions: quiz.hasquestions === undefined ? true : !!quiz.hasquestions,
    status,
    openPath: `/mod/quiz/view.php?id=${Number(quiz.coursemodule)}`,
    attempts: list.map((a) => ({ ...a, reviewPath: a.state === "finished" ? `/mod/quiz/review.php?attempt=${a.id}` : null })),
  };
}

/** Which quizzes of these courses are exams. Everything is a test when the examination site cannot say. */
async function examIds(courseIds: number[]): Promise<Set<number>> {
  try {
    const found = await moodleCall<{ quizzes: any[] }>("local_tutvex_quiz_kinds", { courseids: courseIds });
    return new Set((found?.quizzes || []).filter((q) => q.kind === "exam").map((q) => Number(q.quizid)));
  } catch {
    return new Set();
  }
}

/** The tests in the given courses as one student sees them, with that student's attempts. */
export async function loadStudentTests(studentMoodleId: number, courses: Map<number, string>) {
  const token = await moodleUserToken(studentMoodleId);
  const found = await moodleCall<{ quizzes: any[] }>("mod_quiz_get_quizzes_by_courses", { courseids: [...courses.keys()] }, token);
  const quizzes = (found?.quizzes || []).filter((q) => courses.has(Number(q.course)));
  const exams = await examIds([...courses.keys()]);
  const tests = await Promise.all(
    quizzes.map(async (quiz) => {
      const result = await moodleCall<{ attempts: any[] }>("mod_quiz_get_user_quiz_attempts", { quizid: quiz.id, status: "all" }, token);
      return shapeTest(quiz, result?.attempts || [], courses.get(Number(quiz.course)) || "", exams.has(Number(quiz.id)) ? "exam" : "test");
    }),
  );
  return tests.filter((t) => t.hasQuestions);
}

function sameName(a: unknown, b: unknown) {
  const clean = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().toLowerCase() : "");
  return clean(a) !== "" && clean(a) === clean(b);
}

export default async function examRoutes(app: FastifyInstance) {
  const anyRole = { preHandler: [authMiddleware, roleMiddleware(["tutor", "parent", "admin"])] };
  const people = { preHandler: [authMiddleware, roleMiddleware(["tutor", "parent"])] };

  // Whether examinations are switched on for this server. No secrets.
  app.get("/exams/config", anyRole, async (_req, reply) => {
    return reply.send({ success: true, data: { enabled: isMoodleConfigured() } });
  });

  // Makes sure the caller (a tutor, or a parent's child) has an examination account, and proves
  // the link works by asking Moodle who that account is. Body: { studentId? }.
  app.post("/exams/link", people, async (req, reply) => {
    if (!isMoodleConfigured()) return fail(reply, 503, "The examination system is not set up on this server.");
    const who = caller(req);
    const person = await resolvePerson(who, (req.body as any)?.studentId);
    if ("error" in person) return fail(reply, person.status, person.error);
    try {
      const moodleId = await ensureMoodleUser(person);
      const token = await moodleUserToken(moodleId);
      const info = await moodleCall<any>("core_webservice_get_site_info", {}, token);
      if (Number(info?.userid) !== moodleId) return fail(reply, 502, "The examination account could not be confirmed.");
      return reply.send({ success: true, data: { linked: true, kind: person.kind, name: info.fullname || person.fullName } });
    } catch (error) {
      return moodleFailure(reply, req, error);
    }
  });

  // A single-use link that opens the examination site already signed in (valid for one minute).
  // Body: { studentId?, path? } where path is a page on the examination site, e.g. "/my/".
  app.post("/exams/sso", people, async (req, reply) => {
    if (!isMoodleConfigured()) return fail(reply, 503, "The examination system is not set up on this server.");
    const who = caller(req);
    const body = (req.body as any) || {};
    const person = await resolvePerson(who, body.studentId);
    if ("error" in person) return fail(reply, person.status, person.error);
    // Only a path on the examination site itself: never a full address.
    const path = typeof body.path === "string" && /^\/[A-Za-z0-9\-._~\/?&=%]*$/.test(body.path) && !body.path.startsWith("//") ? body.path.slice(0, 200) : "";
    try {
      const moodleId = await ensureMoodleUser(person);
      const link = await moodleLoginUrl(moodleId, path);
      return reply.send({ success: true, data: { url: link.url, expiresAt: new Date(link.expires * 1000).toISOString() } });
    } catch (error) {
      return moodleFailure(reply, req, error);
    }
  });

  // Parent: the children who can take tests (student profiles and assigned children known by name).
  app.get("/exams/children", { preHandler: [authMiddleware, roleMiddleware(["parent"])] }, async (req, reply) => {
    const who = caller(req);
    if (!Types.ObjectId.isValid(who.id)) return fail(reply, 404, "Account not found.");
    const children = await childrenOf(String(who.id));
    return reply.send({ success: true, data: children.map(({ id, name, classGrade }) => ({ id, name, classGrade })) });
  });

  // Parent (for one child): every test from the tutors assigned to that child, with attempts and marks.
  // Query: studentId.
  app.get("/exams/tests", { preHandler: [authMiddleware, roleMiddleware(["parent"])] }, async (req, reply) => {
    if (!isMoodleConfigured()) return fail(reply, 503, "The examination system is not set up on this server.");
    const who = caller(req);
    const person = await resolvePerson(who, (req.query as any)?.studentId);
    if ("error" in person) return fail(reply, person.status, person.error);
    try {
      const studentMoodleId = await ensureMoodleUser(person);
      // The tutors an admin has assigned to this child decide which tests the child gets.
      // Older requests carry only the child's name, so those are matched by name within this parent's own requests.
      const links = await ParentRequest.find({ parent: who.id, status: "assigned", tutor: { $ne: null } }).select("tutor student studentName").lean();
      const tutorIds = [
        ...new Set(
          links
            .filter((l: any) => (l.student ? String(l.student) === person.tutvexId : sameName(l.studentName, person.fullName)))
            .map((l: any) => String(l.tutor)),
        ),
      ];
      const courses = new Map<number, string>();
      for (const tutorId of tutorIds) {
        const space = await tutorSpace(tutorId);
        if (!space) continue;
        await enrolStudent(studentMoodleId, space.courseId);
        courses.set(space.courseId, space.name);
      }
      // Moodle's own enrolments are what count: they also cover batches and exams an admin has put the child in.
      // Asked as the student: Moodle shows a person their own enrolments.
      const ownToken = await moodleUserToken(studentMoodleId);
      const enrolled = await moodleCall<any[]>("core_enrol_get_users_courses", { userid: studentMoodleId }, ownToken);
      for (const course of Array.isArray(enrolled) ? enrolled : []) {
        const id = Number(course.id);
        if (!id || courses.has(id) || !String(course.shortname || "").startsWith("tutvex-")) continue;
        courses.set(id, String(course.fullname || "").replace(/: tests and exams$/, ""));
      }
      if (courses.size === 0) return reply.send({ success: true, data: { tests: [], tutors: 0 } });

      const tests = await loadStudentTests(studentMoodleId, courses);
      return reply.send({ success: true, data: { tests, tutors: courses.size } });
    } catch (error) {
      return moodleFailure(reply, req, error);
    }
  });

  // Tutor: their test area. Makes it on first use, puts every assigned student in it, and lists the tests.
  app.get("/exams/tutor", { preHandler: [authMiddleware, roleMiddleware(["tutor"])] }, async (req, reply) => {
    if (!isMoodleConfigured()) return fail(reply, 503, "The examination system is not set up on this server.");
    const who = caller(req);
    try {
      const space = await tutorSpace(who.id);
      if (!space) return fail(reply, 404, "Account not found.");
      const links = await ParentRequest.find({ tutor: who.id, status: "assigned" }).select("student studentName parent").lean();
      const studentIds = new Set<string>();
      const named = new Map<string, string>();
      for (const link of links as any[]) {
        if (link.student) {
          studentIds.add(String(link.student));
        } else if (link.studentName && Types.ObjectId.isValid(String(link.parent))) {
          // Older requests carry only the child's name: find that child among the same parent's students.
          const siblings = await Student.find({ parent_id: link.parent }).select("full_name").lean();
          const match = (siblings as any[]).find((s) => sameName(s.full_name, link.studentName));
          if (match) studentIds.add(String(match._id));
          else if (cleanName(link.studentName)) named.set(namedChildId(link.parent, link.studentName), cleanName(link.studentName));
        }
      }
      const students = await Student.find({ _id: { $in: [...studentIds] } }).select("full_name class").lean();
      for (const student of students as any[]) {
        const moodleId = await ensureMoodleUser({ kind: "student", tutvexId: String(student._id), fullName: student.full_name || "Student" });
        await enrolStudent(moodleId, space.courseId);
      }
      for (const [id, fullName] of named) {
        const moodleId = await ensureMoodleUser({ kind: "student", tutvexId: id, fullName });
        await enrolStudent(moodleId, space.courseId);
      }
      const exams = await examIds([space.courseId]);
      const found = await moodleCall<{ quizzes: any[] }>("mod_quiz_get_quizzes_by_courses", { courseids: [space.courseId] });
      const tests = (found?.quizzes || []).map((q) => ({
        id: Number(q.id),
        moduleId: Number(q.coursemodule),
        name: String(q.name || "Test"),
        kind: exams.has(Number(q.id)) ? "exam" : "test",
        opensAt: iso(q.timeopen),
        closesAt: iso(q.timeclose),
        timeLimitMinutes: q.timelimit ? Math.round(Number(q.timelimit) / 60) : null,
        maxMarks: Number(q.grade) || 0,
        openPath: `/mod/quiz/view.php?id=${Number(q.coursemodule)}`,
        resultsPath: `/mod/quiz/report.php?id=${Number(q.coursemodule)}&mode=overview`,
      }));
      return reply.send({
        success: true,
        data: {
          students: [
            ...(students as any[]).map((s) => ({ id: String(s._id), name: s.full_name || "Student", classGrade: s.class || "" })),
            ...[...named].map(([id, name]) => ({ id, name, classGrade: "" })),
          ],
          tests,
          managePath: `/course/view.php?id=${space.courseId}`,
        },
      });
    } catch (error) {
      return moodleFailure(reply, req, error);
    }
  });

  const tutorOnly = { preHandler: [authMiddleware, roleMiddleware(["tutor"])] };

  // Tutor: makes a test with its questions. Body: { name, description?, timeLimitMinutes?, opensAt?, closesAt?,
  // attemptsAllowed?, questions: [{ kind, text, marks, options?, answerTrue?, answerNumber?, tolerance? }] }
  app.post("/exams/tutor/tests", tutorOnly, async (req, reply) => {
    if (!isMoodleConfigured()) return fail(reply, 503, "The examination system is not set up on this server.");
    const who = caller(req);
    const body = (req.body as any) || {};
    const exam = body.kind === "exam";
    const word = exam ? "exam" : "test";
    const name = typeof body.name === "string" ? body.name.replace(/\s+/g, " ").trim().slice(0, 120) : "";
    if (name.length < 3) return fail(reply, 400, `Give the ${word} a name.`);
    const description = typeof body.description === "string" ? body.description.trim().slice(0, 1000) : "";
    const minutes = body.timeLimitMinutes === undefined || body.timeLimitMinutes === null ? 0 : Number(body.timeLimitMinutes);
    if (!Number.isInteger(minutes) || minutes < 0 || minutes > 600) return fail(reply, 400, "The time limit must be between 1 and 600 minutes, or left empty.");
    const attempts = exam || body.attemptsAllowed === undefined || body.attemptsAllowed === null ? 1 : Number(body.attemptsAllowed);
    if (!Number.isInteger(attempts) || attempts < 0 || attempts > 10) return fail(reply, 400, "Attempts must be between 1 and 10, or 0 for unlimited.");
    const when = (value: unknown) => {
      if (value === undefined || value === null || value === "") return 0;
      const time = new Date(String(value)).getTime();
      return Number.isFinite(time) ? Math.floor(time / 1000) : -1;
    };
    const opens = when(body.opensAt);
    const closes = when(body.closesAt);
    if (opens < 0 || closes < 0) return fail(reply, 400, "The opening or closing time is not a valid date.");
    if (closes && closes <= Date.now() / 1000) return fail(reply, 400, "The closing time must be in the future.");
    if (opens && closes && closes <= opens) return fail(reply, 400, `The ${word} must close after it opens.`);
    if (exam && minutes < 1) return fail(reply, 400, "An exam needs a time limit.");
    if (exam && !closes) return fail(reply, 400, "An exam needs a closing time. Marks are shown to students after it.");
    if (exam && closes - Math.max(opens, Math.floor(Date.now() / 1000)) < minutes * 60) return fail(reply, 400, "The exam must stay open for at least its time limit.");
    const raw = Array.isArray(body.questions) ? body.questions : [];
    if (raw.length < 1) return fail(reply, 400, "Add at least one question.");
    if (raw.length > MAX_QUESTIONS) return fail(reply, 400, `A test can have at most ${MAX_QUESTIONS} questions.`);
    const questions: TestQuestion[] = [];
    for (let i = 0; i < raw.length; i++) {
      const question = readQuestion(raw[i], i + 1);
      if (typeof question === "string") return fail(reply, 400, question);
      questions.push(question);
    }
    try {
      const space = await tutorSpace(who.id);
      if (!space) return fail(reply, 404, "Account not found.");
      const made = await moodleCall<any>("local_tutvex_create_quiz", {
        courseid: space.courseId,
        name,
        intro: description,
        timelimit: minutes * 60,
        timeopen: opens,
        timeclose: closes,
        attempts,
        gift: toGiftFile(questions),
        marks: questions.map((q) => q.marks),
        ...(exam ? { kind: "exam" } : {}),
      });
      return reply.status(201).send({
        success: true,
        message: exam ? "Exam created. Your students can see it now." : "Test created. Your students can see it now.",
        data: { id: Number(made.quizid), moduleId: Number(made.cmid), questions: Number(made.questions), maxMarks: Number(made.marks) },
      });
    } catch (error) {
      return moodleFailure(reply, req, error);
    }
  });

  // Tutor: who has taken one of their tests, and the marks.
  app.get("/exams/tutor/tests/:id/results", tutorOnly, async (req, reply) => {
    if (!isMoodleConfigured()) return fail(reply, 503, "The examination system is not set up on this server.");
    const quizId = Number((req.params as any).id);
    if (!Number.isInteger(quizId) || quizId < 1) return fail(reply, 400, "Test not found.");
    try {
      const space = await tutorSpace(caller(req).id);
      if (!space) return fail(reply, 404, "Account not found.");
      // The course id comes from the signed-in tutor, so another tutor's test is simply not found.
      const result = await moodleCall<any>("local_tutvex_quiz_results", { courseid: space.courseId, quizid: quizId });
      const attempts = (result.attempts || []).map((a: any) => ({
        id: Number(a.id),
        studentId: String(a.studentidnumber || "").replace(/^tutvex-student-/, ""),
        studentName: String(a.studentname || "Student"),
        number: Number(a.attempt),
        state: String(a.state),
        marks: a.state === "finished" && a.graded ? Number(a.marks) : null,
        needsMarking: a.state === "finished" && !a.graded,
        startedAt: iso(a.timestart),
        finishedAt: iso(a.timefinish),
        reviewPath: a.state === "finished" ? `/mod/quiz/review.php?attempt=${Number(a.id)}` : null,
      }));
      return reply.send({
        success: true,
        data: { name: String(result.name), maxMarks: Number(result.maxmarks), questions: Number(result.questions), attempts },
      });
    } catch (error) {
      if (error instanceof MoodleError && /invalidrecord|dml_missing_record/.test(error.code)) return fail(reply, 404, "Test not found.");
      return moodleFailure(reply, req, error);
    }
  });

  // Tutor: removes one of their tests together with its attempts.
  app.delete("/exams/tutor/tests/:id", tutorOnly, async (req, reply) => {
    if (!isMoodleConfigured()) return fail(reply, 503, "The examination system is not set up on this server.");
    const quizId = Number((req.params as any).id);
    if (!Number.isInteger(quizId) || quizId < 1) return fail(reply, 400, "Test not found.");
    try {
      const space = await tutorSpace(caller(req).id);
      if (!space) return fail(reply, 404, "Account not found.");
      await moodleCall("local_tutvex_delete_quiz", { courseid: space.courseId, quizid: quizId });
      return reply.send({ success: true, message: "Test deleted." });
    } catch (error) {
      if (error instanceof MoodleError && /invalidrecord|dml_missing_record/.test(error.code)) return fail(reply, 404, "Test not found.");
      return moodleFailure(reply, req, error);
    }
  });
}
