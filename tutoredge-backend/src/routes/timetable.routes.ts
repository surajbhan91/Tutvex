import crypto from "crypto";
import { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { Types } from "mongoose";
import { authMiddleware, roleMiddleware } from "../middlewares/auth";
import ParentRequest from "../models/ParentRequest";
import TutorTimetable, { ITimetableEntry } from "../models/TutorTimetable";
import { WEEK_DAYS } from "../models/TutorSchedule";
import notificationService from "../services/notification.service";
import fcmService from "../services/fcm.service";

// The weekly course timetable.
//   tutor : makes and changes their own timetable, for all their students or for one of them
//   parent: sees the slots that apply to their own children, from every tutor assigned to them
// A slot can only name a student who is assigned to that tutor; that is checked here, on save.

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const MAX_ENTRIES = 60;
const NOTIFY_GAP_MS = 10 * 60 * 1000;
const lastNotifiedAt = new Map<string, number>();

function fail(reply: FastifyReply, status: number, message: string) {
  return reply.status(status).send({ success: false, message });
}

function cleanText(value: unknown, max: number): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

function sorted<T extends { day: string; startTime: string }>(entries: T[]): T[] {
  const order = new Map<string, number>(WEEK_DAYS.map((d, i) => [d, i]));
  return [...entries].sort((a, b) => (order.get(a.day)! - order.get(b.day)!) || a.startTime.localeCompare(b.startTime));
}

/** The students (assigned requests) of a tutor, as the tutor may name them in a slot. */
async function studentsOf(tutorId: string) {
  const requests = await ParentRequest.find({ tutor: tutorId, status: "assigned" })
    .populate("student", "full_name")
    .select("student studentName parent")
    .lean();
  return requests.map((r: any) => ({
    requestId: String(r._id),
    parentId: r.parent ? String(r.parent._id || r.parent) : "",
    studentName: r.student?.full_name || r.studentName || "Student",
  }));
}

export default async function timetableRoutes(app: FastifyInstance) {
  const tutorOnly = { preHandler: [authMiddleware, roleMiddleware(["tutor"])] };
  const parentOnly = { preHandler: [authMiddleware, roleMiddleware(["parent"])] };
  const me = (req: FastifyRequest) => String((req as any).user.id);

  function tutorView(entries: ITimetableEntry[], students: { requestId: string; studentName: string }[], updatedAt?: Date) {
    const names = new Map(students.map((s) => [s.requestId, s.studentName]));
    return {
      entries: sorted(entries)
        // A slot for a student who is no longer with this tutor is not shown (and is dropped on the next save).
        .filter((e) => !e.requestId || names.has(String(e.requestId)))
        .map((e) => ({
          id: e.id,
          day: e.day,
          startTime: e.startTime,
          endTime: e.endTime,
          subject: e.subject,
          topic: e.topic || "",
          requestId: e.requestId ? String(e.requestId) : null,
          studentName: e.requestId ? names.get(String(e.requestId)) : "All students",
        })),
      students: students.map((s) => ({ requestId: s.requestId, studentName: s.studentName })),
      updatedAt: updatedAt || null,
    };
  }

  app.get("/tutor/timetable", tutorOnly, async (req, reply) => {
    try {
      const [timetable, students] = await Promise.all([TutorTimetable.findOne({ tutorId: me(req) }).lean(), studentsOf(me(req))]);
      return reply.send({ success: true, data: tutorView((timetable?.entries || []) as ITimetableEntry[], students, timetable?.updatedAt) });
    } catch (err) {
      req.log.error({ err }, "timetable load failed");
      return fail(reply, 500, "Could not load your timetable.");
    }
  });

  app.put("/tutor/timetable", tutorOnly, async (req, reply) => {
    try {
      const tutorId = me(req);
      const raw = (req.body as any)?.entries;
      if (!Array.isArray(raw)) return fail(reply, 400, "Send the timetable slots.");
      if (raw.length > MAX_ENTRIES) return fail(reply, 400, `A timetable can have up to ${MAX_ENTRIES} slots.`);
      const students = await studentsOf(tutorId);
      const allowed = new Set(students.map((s) => s.requestId));
      const entries: ITimetableEntry[] = [];
      for (const item of raw) {
        const day = String(item?.day || "");
        const startTime = String(item?.startTime || "");
        const endTime = String(item?.endTime || "");
        const subject = cleanText(item?.subject, 60);
        if (!(WEEK_DAYS as readonly string[]).includes(day)) return fail(reply, 400, "Choose a day for every slot.");
        if (!TIME_RE.test(startTime) || !TIME_RE.test(endTime)) return fail(reply, 400, "Choose a start and end time for every slot.");
        if (endTime <= startTime) return fail(reply, 400, `On ${day}, the class must end after it starts.`);
        if (!subject) return fail(reply, 400, "Every slot needs a subject.");
        let requestId: Types.ObjectId | null = null;
        if (item?.requestId != null && item.requestId !== "") {
          const id = String(item.requestId);
          if (!allowed.has(id)) return fail(reply, 403, "A slot names a student who is not assigned to you.");
          requestId = new Types.ObjectId(id);
        }
        const id = typeof item?.id === "string" && /^[a-f0-9]{16}$/.test(item.id) ? item.id : crypto.randomBytes(8).toString("hex");
        entries.push({ id, day: day as any, startTime, endTime, subject, topic: cleanText(item?.topic, 160), requestId });
      }
      // The same student cannot be in two classes of this tutor at once.
      const ordered = sorted(entries);
      for (let i = 0; i < ordered.length; i++) {
        for (let j = i + 1; j < ordered.length && ordered[j].day === ordered[i].day; j++) {
          const a = ordered[i];
          const b = ordered[j];
          const sameStudent = !a.requestId || !b.requestId || String(a.requestId) === String(b.requestId);
          if (sameStudent && b.startTime < a.endTime) {
            return fail(reply, 400, `On ${a.day}, ${a.subject} (${a.startTime}-${a.endTime}) and ${b.subject} (${b.startTime}-${b.endTime}) overlap.`);
          }
        }
      }
      if (new Set(entries.map((e) => e.id)).size !== entries.length) return fail(reply, 400, "Two slots have the same id.");
      const saved = await TutorTimetable.findOneAndUpdate(
        { tutorId },
        { $set: { entries: ordered } },
        { new: true, upsert: true, setDefaultsOnInsert: true }
      ).lean();

      // Tell the parents, but not on every small edit.
      const last = lastNotifiedAt.get(tutorId) || 0;
      if (Date.now() - last > NOTIFY_GAP_MS) {
        lastNotifiedAt.set(tutorId, Date.now());
        if (lastNotifiedAt.size > 500) lastNotifiedAt.clear();
        const parents = new Set(
          students.filter((s) => s.parentId && ordered.some((e) => !e.requestId || String(e.requestId) === s.requestId)).map((s) => s.parentId)
        );
        for (const parentId of parents) {
          const title = "Class timetable updated";
          const message = "Your tutor has updated the weekly class timetable. Tap to see it.";
          notificationService
            .createNotification(parentId, "live_class_updated", title, message, "/timetable", { timetable: true })
            .catch((err: unknown) => req.log.warn({ err }, "timetable notification not saved"));
          fcmService
            .sendToUser(parentId, { title, body: message, type: "TIMETABLE_UPDATED", url: "/timetable", metadata: { timetable: "true" } })
            .catch((err: unknown) => req.log.warn({ err }, "timetable push not sent"));
        }
      }
      return reply.send({ success: true, message: "Timetable saved.", data: tutorView((saved?.entries || []) as ITimetableEntry[], students, saved?.updatedAt) });
    } catch (err) {
      req.log.error({ err }, "timetable save failed");
      return fail(reply, 500, "Could not save the timetable.");
    }
  });

  // Everything on this parent's children's weekly timetable, across all their tutors.
  app.get("/parent/timetable", parentOnly, async (req, reply) => {
    try {
      const requests = await ParentRequest.find({ parent: me(req), status: "assigned", tutor: { $ne: null } })
        .populate("tutor", "fullName")
        .populate("student", "full_name")
        .select("tutor student studentName")
        .lean();
      const tutorIds = [...new Set(requests.map((r: any) => String(r.tutor?._id || "")).filter(Boolean))];
      const timetables = await TutorTimetable.find({ tutorId: { $in: tutorIds } }).lean();
      const byTutor = new Map(timetables.map((t) => [String(t.tutorId), t]));
      const entries: any[] = [];
      for (const r of requests as any[]) {
        const tutorId = String(r.tutor?._id || "");
        const timetable = byTutor.get(tutorId);
        if (!timetable) continue;
        for (const e of timetable.entries as ITimetableEntry[]) {
          if (e.requestId && String(e.requestId) !== String(r._id)) continue;
          entries.push({
            id: `${e.id}-${r._id}`,
            day: e.day,
            startTime: e.startTime,
            endTime: e.endTime,
            subject: e.subject,
            topic: e.topic || "",
            tutorId,
            tutorName: r.tutor?.fullName || "Tutor",
            requestId: String(r._id),
            studentName: r.student?.full_name || r.studentName || "Student",
          });
        }
      }
      return reply.send({ success: true, data: { entries: sorted(entries) } });
    } catch (err) {
      req.log.error({ err }, "parent timetable failed");
      return fail(reply, 500, "Could not load the timetable.");
    }
  });
}
