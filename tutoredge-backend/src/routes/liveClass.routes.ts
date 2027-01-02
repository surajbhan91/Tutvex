import crypto from "crypto";
import { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { Types } from "mongoose";
import { authMiddleware, roleMiddleware } from "../middlewares/auth";
import LiveClass, { ILiveClass } from "../models/LiveClass";
import ParentRequest from "../models/ParentRequest";
import User from "../models/User";
import notificationService from "../services/notification.service";
import fcmService from "../services/fcm.service";
import fs from "fs";
import { findClassFile, looksLike, storeClassFile } from "../services/classFiles";
import {
  closeRoom,
  createJoinToken,
  createPrivateRoom,
  isLiveKitConfigured,
  liveKitUrl,
} from "../services/livekit.service";

// Live one-to-one classes.
//
// Who may do what is decided here on every request, never by the app:
//   tutor  : schedules, starts, ends and cancels classes with students assigned to them
//            (a ParentRequest with status "assigned" and this tutor)
//   parent : sees and joins the classes of their own children (there is no student login;
//            the parent account acts for the child)
//   admin  : read-only list
// A room can only be entered with a token from POST /live-classes/:id/token, which is issued
// only to the class's tutor or parent and only while the class is live.

const MIN_DURATION = 15;
const MAX_DURATION = 180;
const JOIN_EARLY_MINUTES = 10; // a tutor may start this long before the scheduled time
const LATE_AFTER_MINUTES = 10; // joined later than this after the class began = late
const MISSED_AFTER_MINUTES = 30; // never started this long after the scheduled end = missed
const FILE_TYPES: Record<string, string> = {
  "application/pdf": ".pdf",
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};
const MAX_FILES_PER_CLASS = 30;

type Caller = { id: string; role: "tutor" | "parent" | "admin" };

function caller(req: FastifyRequest): Caller {
  return (req as any).user as Caller;
}

function fail(reply: FastifyReply, status: number, message: string) {
  return reply.status(status).send({ success: false, message });
}

function isId(value: unknown): value is string {
  return typeof value === "string" && Types.ObjectId.isValid(value);
}

function cleanText(value: unknown, max: number): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

function istDateTime(date: Date): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date);
}

// "scheduled" classes that nobody started are reported as "missed" without rewriting the record.
function displayStatus(c: Pick<ILiveClass, "status" | "scheduledAt" | "durationMinutes">): string {
  if (c.status !== "scheduled") return c.status;
  const missedAt = c.scheduledAt.getTime() + (c.durationMinutes + MISSED_AFTER_MINUTES) * 60_000;
  return Date.now() > missedAt ? "missed" : "scheduled";
}

// A class whose tutor left without ending it (app closed, phone died) would stay "live" for ever,
// and the parent would keep seeing "Join class". Long after its planned end it is completed here,
// with the attendance the server itself saw.
const FORGOTTEN_AFTER_MINUTES = 90;

async function closeForgottenClasses(req: FastifyRequest, scope: Record<string, unknown>) {
  try {
    const live = await LiveClass.find({ ...scope, status: "live" }).limit(20);
    const now = Date.now();
    for (const c of live) {
      const startedAt = c.startedAt || c.scheduledAt;
      const plannedEnd = Math.max(startedAt.getTime(), c.scheduledAt.getTime()) + c.durationMinutes * 60_000;
      if (now < plannedEnd + FORGOTTEN_AFTER_MINUTES * 60_000) continue;
      // The class is taken to have ended when the last person left, or at its planned end.
      const lastSeen = Math.max(c.tutorLeftAt?.getTime() || 0, c.studentLeftAt?.getTime() || 0);
      const endedAt = new Date(lastSeen > startedAt.getTime() ? Math.min(lastSeen, now) : plannedEnd);
      const done = await LiveClass.findOneAndUpdate(
        { _id: c._id, status: "live" },
        {
          $set: {
            status: "completed",
            endedAt,
            durationSeconds: Math.max(0, Math.round((endedAt.getTime() - startedAt.getTime()) / 1000)),
            attendance: !c.studentJoinedAt
              ? "absent"
              : c.studentJoinedAt.getTime() - startedAt.getTime() > LATE_AFTER_MINUTES * 60_000
                ? "late"
                : "present",
          },
        }
      );
      if (done && isLiveKitConfigured()) closeRoom(c.roomName).catch(() => undefined);
    }
  } catch (err) {
    req.log.warn({ err }, "could not close forgotten classes");
  }
}

function serialize(c: any, role: Caller["role"]) {
  const tutor = c.tutor && typeof c.tutor === "object" && c.tutor._id ? c.tutor : null;
  const parent = c.parent && typeof c.parent === "object" && c.parent._id ? c.parent : null;
  const startsInMs = new Date(c.scheduledAt).getTime() - Date.now();
  const status = displayStatus(c);
  return {
    id: String(c._id),
    status,
    subject: c.subject,
    topic: c.topic || "",
    scheduledAt: c.scheduledAt,
    durationMinutes: c.durationMinutes,
    studentName: c.studentName,
    tutor: tutor
      ? { id: String(tutor._id), name: tutor.fullName || "Tutor", image: tutor.profileImage || null, subjects: tutor.subjects || [] }
      : { id: String(c.tutor), name: "Tutor", image: null, subjects: [] },
    // Parent contact details are not part of a class; only the name is shared.
    parent: parent ? { id: String(parent._id), name: parent.fullName || "Parent" } : { id: String(c.parent), name: "Parent" },
    startedAt: c.startedAt,
    endedAt: c.endedAt,
    durationSeconds: c.durationSeconds || 0,
    tutorJoinedAt: c.tutorJoinedAt,
    studentJoinedAt: c.studentJoinedAt,
    studentLeftAt: c.studentLeftAt,
    attendance: c.attendance,
    // Written by the tutor for the student when the class ends; the parent reads them with the class.
    tutorNotes: c.tutorNotes || "",
    cancelReason: c.cancelReason || "",
    files: (c.files || []).map((f: any) => ({ name: f.name, url: f.url, mime: f.mime, size: f.size, uploadedBy: f.uploadedBy, uploadedAt: f.uploadedAt })),
    canStart: role === "tutor" && status === "scheduled" && startsInMs <= JOIN_EARLY_MINUTES * 60_000,
    canJoin: status === "live" && role !== "admin",
    createdAt: c.createdAt,
  };
}

const POPULATE_TUTOR = "fullName profileImage subjects";
const POPULATE_PARENT = "fullName";

async function findForCaller(id: string, who: Caller) {
  if (!isId(id)) return null;
  const filter: any = { _id: id };
  if (who.role === "tutor") filter.tutor = who.id;
  else if (who.role === "parent") filter.parent = who.id;
  return LiveClass.findOne(filter).populate("tutor", POPULATE_TUTOR).populate("parent", POPULATE_PARENT);
}

const INVITE_GAP_MS = 20_000;
const lastInviteAt = new Map<string, number>();

async function notify(
  req: FastifyRequest,
  userId: string,
  type: "live_class_scheduled" | "live_class_started" | "live_class_cancelled" | "live_class_updated",
  title: string,
  message: string,
  classId: string
) {
  const link = `/live-classes/${classId}`;
  try {
    await notificationService.createNotification(userId, type, title, message, link, { liveClassId: classId });
  } catch (err) {
    req.log.warn({ err }, "live class notification not saved");
  }
  // Push is best effort and goes only to this user's devices.
  fcmService
    .sendToUser(userId, { title, body: message, type: type.toUpperCase(), url: link, metadata: { liveClassId: classId } })
    .catch((err: unknown) => req.log.warn({ err }, "live class push not sent"));
}

function parseSchedule(body: any): { when: Date; duration: number } | string {
  const when = new Date(typeof body?.scheduledAt === "string" ? body.scheduledAt : NaN);
  if (isNaN(when.getTime())) return "Choose a valid date and time.";
  if (when.getTime() < Date.now() - 5 * 60_000) return "The class time must be in the future.";
  if (when.getTime() > Date.now() + 180 * 86_400_000) return "Classes can be scheduled up to 6 months ahead.";
  const duration = Math.round(Number(body?.durationMinutes));
  if (!Number.isFinite(duration) || duration < MIN_DURATION || duration > MAX_DURATION) {
    return `Duration must be between ${MIN_DURATION} and ${MAX_DURATION} minutes.`;
  }
  return { when, duration };
}

async function clashes(tutorId: string, when: Date, duration: number, exceptId?: string): Promise<boolean> {
  const end = new Date(when.getTime() + duration * 60_000);
  const nearby = await LiveClass.find({
    tutor: tutorId,
    status: { $in: ["scheduled", "live"] },
    scheduledAt: { $lt: end, $gt: new Date(when.getTime() - MAX_DURATION * 60_000) },
    ...(exceptId ? { _id: { $ne: exceptId } } : {}),
  })
    .select("scheduledAt durationMinutes status")
    .lean();
  return nearby.some((c) => {
    if (displayStatus(c as any) === "missed") return false;
    const otherEnd = c.scheduledAt.getTime() + c.durationMinutes * 60_000;
    return c.scheduledAt.getTime() < end.getTime() && otherEnd > when.getTime();
  });
}

export default async function liveClassRoutes(app: FastifyInstance) {
  const anyRole = { preHandler: [authMiddleware, roleMiddleware(["tutor", "parent", "admin"])] };
  const participant = { preHandler: [authMiddleware, roleMiddleware(["tutor", "parent"])] };
  const tutorOnly = { preHandler: [authMiddleware, roleMiddleware(["tutor"])] };

  // Whether the server has a LiveKit server to send people to. No secrets are returned.
  app.get("/live-classes/config", anyRole, async (_req, reply) => {
    return reply.send({ success: true, data: { enabled: isLiveKitConfigured() } });
  });

  // Students this tutor may schedule a class with.
  app.get("/live-classes/students", tutorOnly, async (req, reply) => {
    try {
      const requests = await ParentRequest.find({ tutor: caller(req).id, status: "assigned" })
        .populate("parent", "fullName")
        .populate("student", "full_name class board")
        .sort({ updatedAt: -1 })
        .lean();
      const data = requests
        // Leads typed in by an admin carry a made-up parent id: nobody could ever join those.
        .filter((r: any) => r.parent && r.parent._id)
        .map((r: any) => ({
          requestId: String(r._id),
          studentName: r.student?.full_name || r.studentName || "Student",
          classGrade: r.student?.class || r.classGrade || "",
          board: r.student?.board || r.board || "",
          subjects: Array.isArray(r.academicNeeds) ? r.academicNeeds : [],
          parentName: r.parent.fullName || "Parent",
        }));
      return reply.send({ success: true, data });
    } catch (err) {
      req.log.error({ err }, "live class students failed");
      return fail(reply, 500, "Could not load your students.");
    }
  });

  // Schedule a class.
  app.post("/live-classes", tutorOnly, async (req, reply) => {
    try {
      const who = caller(req);
      const body: any = req.body || {};
      if (!isId(body.requestId)) return fail(reply, 400, "Choose a student.");
      const subject = cleanText(body.subject, 80);
      if (!subject) return fail(reply, 400, "Enter the subject.");
      const schedule = parseSchedule(body);
      if (typeof schedule === "string") return fail(reply, 400, schedule);

      const request: any = await ParentRequest.findOne({ _id: body.requestId, tutor: who.id, status: "assigned" })
        .populate("student", "full_name")
        .lean();
      if (!request) return fail(reply, 403, "This student is not assigned to you.");
      const parent = await User.findOne({ _id: request.parent, role: "parent" }).select("_id").lean();
      if (!parent) return fail(reply, 400, "This student has no parent account on Tutvex, so an online class cannot be scheduled.");
      if (await clashes(who.id, schedule.when, schedule.duration)) {
        return fail(reply, 409, "You already have a class at that time.");
      }

      const created = await LiveClass.create({
        parentRequest: request._id,
        tutor: who.id,
        parent: parent._id,
        student: request.student?._id || null,
        studentName: request.student?.full_name || request.studentName || "Student",
        subject,
        topic: cleanText(body.topic, 200),
        scheduledAt: schedule.when,
        durationMinutes: schedule.duration,
        roomName: `tutvex-${crypto.randomBytes(16).toString("hex")}`,
      });
      const full = await findForCaller(String(created._id), who);
      const tutorName = (full as any)?.tutor?.fullName || "Your tutor";
      await notify(
        req,
        String(parent._id),
        "live_class_scheduled",
        "Online class scheduled",
        `${tutorName} scheduled a ${subject} class for ${created.studentName} on ${istDateTime(schedule.when)}.`,
        String(created._id)
      );
      return reply.status(201).send({ success: true, data: serialize(full, who.role) });
    } catch (err) {
      req.log.error({ err }, "schedule live class failed");
      return fail(reply, 500, "Could not schedule the class.");
    }
  });

  // List: ?scope=upcoming (scheduled and live, soonest first) or ?scope=past (newest first).
  app.get("/live-classes", anyRole, async (req, reply) => {
    try {
      const who = caller(req);
      const scope = (req.query as any)?.scope === "past" ? "past" : "upcoming";
      const filter: any = {};
      if (who.role === "tutor") filter.tutor = who.id;
      else if (who.role === "parent") filter.parent = who.id;
      await closeForgottenClasses(req, filter);
      const all = await LiveClass.find(filter)
        .populate("tutor", POPULATE_TUTOR)
        .populate("parent", POPULATE_PARENT)
        .sort({ scheduledAt: -1 })
        .limit(300);
      const rows = all.map((c) => serialize(c, who.role));
      const upcoming = rows.filter((c) => c.status === "scheduled" || c.status === "live");
      const data =
        scope === "upcoming"
          ? upcoming.sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime())
          : rows.filter((c) => c.status !== "scheduled" && c.status !== "live");
      return reply.send({ success: true, data });
    } catch (err) {
      req.log.error({ err }, "list live classes failed");
      return fail(reply, 500, "Could not load classes.");
    }
  });

  app.get("/live-classes/:id", anyRole, async (req, reply) => {
    try {
      const who = caller(req);
      const found = await findForCaller((req.params as any).id, who);
      if (!found) return fail(reply, 404, "Class not found.");
      return reply.send({ success: true, data: serialize(found, who.role) });
    } catch (err) {
      req.log.error({ err }, "get live class failed");
      return fail(reply, 500, "Could not load the class.");
    }
  });

  // Change the time, duration, subject or topic of a class that has not started.
  app.patch("/live-classes/:id", tutorOnly, async (req, reply) => {
    try {
      const who = caller(req);
      const found = await findForCaller((req.params as any).id, who);
      if (!found) return fail(reply, 404, "Class not found.");
      if (found.status !== "scheduled") return fail(reply, 409, "Only a class that has not started can be changed.");
      const body: any = req.body || {};
      let timeChanged = false;
      if (body.scheduledAt !== undefined || body.durationMinutes !== undefined) {
        const schedule = parseSchedule({
          scheduledAt: body.scheduledAt ?? found.scheduledAt.toISOString(),
          durationMinutes: body.durationMinutes ?? found.durationMinutes,
        });
        if (typeof schedule === "string") return fail(reply, 400, schedule);
        if (await clashes(who.id, schedule.when, schedule.duration, String(found._id))) {
          return fail(reply, 409, "You already have a class at that time.");
        }
        timeChanged = schedule.when.getTime() !== found.scheduledAt.getTime();
        found.scheduledAt = schedule.when;
        found.durationMinutes = schedule.duration;
      }
      if (body.subject !== undefined) {
        const subject = cleanText(body.subject, 80);
        if (!subject) return fail(reply, 400, "Enter the subject.");
        found.subject = subject;
      }
      if (body.topic !== undefined) found.topic = cleanText(body.topic, 200);
      await found.save();
      if (timeChanged) {
        await notify(
          req,
          String((found.parent as any)._id || found.parent),
          "live_class_updated",
          "Online class rescheduled",
          `The ${found.subject} class for ${found.studentName} is now on ${istDateTime(found.scheduledAt)}.`,
          String(found._id)
        );
      }
      return reply.send({ success: true, data: serialize(found, who.role) });
    } catch (err) {
      req.log.error({ err }, "update live class failed");
      return fail(reply, 500, "Could not update the class.");
    }
  });

  app.post("/live-classes/:id/cancel", tutorOnly, async (req, reply) => {
    try {
      const who = caller(req);
      const found = await findForCaller((req.params as any).id, who);
      if (!found) return fail(reply, 404, "Class not found.");
      if (found.status !== "scheduled") return fail(reply, 409, "Only a class that has not started can be cancelled.");
      found.status = "cancelled";
      found.cancelReason = cleanText((req.body as any)?.reason, 300);
      await found.save();
      await notify(
        req,
        String((found.parent as any)._id || found.parent),
        "live_class_cancelled",
        "Online class cancelled",
        `The ${found.subject} class for ${found.studentName} on ${istDateTime(found.scheduledAt)} was cancelled.` +
          (found.cancelReason ? ` Reason: ${found.cancelReason}` : ""),
        String(found._id)
      );
      return reply.send({ success: true, data: serialize(found, who.role) });
    } catch (err) {
      req.log.error({ err }, "cancel live class failed");
      return fail(reply, 500, "Could not cancel the class.");
    }
  });

  // Tutor opens the class. From this moment the parent can get a token.
  app.post("/live-classes/:id/start", tutorOnly, async (req, reply) => {
    try {
      const who = caller(req);
      if (!isLiveKitConfigured()) return fail(reply, 503, "Live classes are not set up on the server yet.");
      const found = await findForCaller((req.params as any).id, who);
      if (!found) return fail(reply, 404, "Class not found.");
      if (found.status === "live") return reply.send({ success: true, data: serialize(found, who.role) });
      if (found.status !== "scheduled") return fail(reply, 409, "This class is already over.");
      const startsInMs = found.scheduledAt.getTime() - Date.now();
      if (startsInMs > JOIN_EARLY_MINUTES * 60_000) {
        return fail(reply, 409, `You can start the class up to ${JOIN_EARLY_MINUTES} minutes before its time.`);
      }
      // The assignment may have ended since the class was scheduled.
      const stillAssigned = await ParentRequest.exists({ _id: found.parentRequest, tutor: who.id, status: "assigned" });
      if (!stillAssigned) return fail(reply, 403, "This student is no longer assigned to you.");

      // Only one request may flip the class to live.
      const started = await LiveClass.findOneAndUpdate(
        { _id: found._id, status: "scheduled" },
        { $set: { status: "live", startedAt: new Date() } },
        { new: true }
      )
        .populate("tutor", POPULATE_TUTOR)
        .populate("parent", POPULATE_PARENT);
      const current = started || (await findForCaller(String(found._id), who));
      if (!current) return fail(reply, 404, "Class not found.");
      if (started) {
        try {
          await createPrivateRoom(started.roomName);
        } catch (err) {
          req.log.warn({ err }, "LiveKit room was not pre-created; it will be created on first join");
        }
        await notify(
          req,
          String((started.parent as any)._id || started.parent),
          "live_class_started",
          "Class is live now",
          `${(started.tutor as any)?.fullName || "Your tutor"} has started the ${started.subject} class for ${started.studentName}. Tap to join.`,
          String(started._id)
        );
      }
      return reply.send({ success: true, data: serialize(current, who.role) });
    } catch (err) {
      req.log.error({ err }, "start live class failed");
      return fail(reply, 500, "Could not start the class.");
    }
  });

  // Room entry: a token for this one room, for this one person, valid for a few minutes.
  app.post("/live-classes/:id/token", participant, async (req, reply) => {
    try {
      const who = caller(req);
      if (!isLiveKitConfigured()) return fail(reply, 503, "Live classes are not set up on the server yet.");
      const found = await findForCaller((req.params as any).id, who);
      if (!found) return fail(reply, 404, "Class not found.");
      if (found.status !== "live") {
        return fail(
          reply,
          409,
          found.status === "scheduled" ? "The tutor has not started this class yet." : "This class is over."
        );
      }
      const isTutor = who.role === "tutor";
      const person: any = isTutor ? found.tutor : found.parent;
      const displayName = isTutor ? person?.fullName || "Tutor" : found.studentName || person?.fullName || "Student";
      const { token, expiresInSeconds } = createJoinToken({
        roomName: found.roomName,
        identity: `${isTutor ? "tutor" : "student"}:${who.id}`,
        displayName,
        role: isTutor ? "tutor" : "student",
      });
      const now = new Date();
      const firstJoin = isTutor ? { tutorJoinedAt: now } : { studentJoinedAt: now };
      const joinedField = isTutor ? "tutorJoinedAt" : "studentJoinedAt";
      await LiveClass.updateOne({ _id: found._id, [joinedField]: null }, { $set: firstJoin });
      return reply.send({
        success: true,
        data: {
          token,
          url: liveKitUrl(),
          expiresInSeconds,
          role: isTutor ? "tutor" : "student",
          displayName,
          startedAt: found.startedAt,
          class: serialize(found, who.role),
        },
      });
    } catch (err) {
      req.log.error({ err }, "live class token failed");
      return fail(reply, 500, "Could not join the class.");
    }
  });

  // Tutor calls the student into a class that is already running: the parent's devices get a
  // notification again. At most one every 20 seconds per class, so the button cannot be used to spam.
  app.post("/live-classes/:id/invite", tutorOnly, async (req, reply) => {
    try {
      const who = caller(req);
      const found = await findForCaller((req.params as any).id, who);
      if (!found) return fail(reply, 404, "Class not found.");
      if (found.status !== "live") return fail(reply, 409, "Start the class first, then call the student.");
      const key = String(found._id);
      const last = lastInviteAt.get(key) || 0;
      const waitMs = INVITE_GAP_MS - (Date.now() - last);
      if (waitMs > 0) return fail(reply, 429, `Already called. Try again in ${Math.ceil(waitMs / 1000)} seconds.`);
      lastInviteAt.set(key, Date.now());
      if (lastInviteAt.size > 500) lastInviteAt.clear();
      await notify(
        req,
        String((found.parent as any)._id || found.parent),
        "live_class_started",
        "Your tutor is calling you to class",
        `${(found.tutor as any)?.fullName || "Your tutor"} is waiting in the ${found.subject} class for ${found.studentName}. Tap to join now.`,
        key
      );
      return reply.send({ success: true, message: "Student called." });
    } catch (err) {
      req.log.error({ err }, "live class invite failed");
      return fail(reply, 500, "Could not call the student.");
    }
  });

  // The app reports when someone leaves the room, for the attendance record.
  app.post("/live-classes/:id/leave", participant, async (req, reply) => {
    try {
      const who = caller(req);
      const found = await findForCaller((req.params as any).id, who);
      if (!found) return fail(reply, 404, "Class not found.");
      if (found.status === "live") {
        const field = who.role === "tutor" ? "tutorLeftAt" : "studentLeftAt";
        await LiveClass.updateOne({ _id: found._id, status: "live" }, { $set: { [field]: new Date() } });
      }
      return reply.send({ success: true });
    } catch (err) {
      req.log.error({ err }, "live class leave failed");
      return fail(reply, 500, "Could not record that you left.");
    }
  });

  // Tutor ends the class and submits attendance. Everyone still in the room is disconnected.
  app.post("/live-classes/:id/end", tutorOnly, async (req, reply) => {
    try {
      const who = caller(req);
      const found = await findForCaller((req.params as any).id, who);
      if (!found) return fail(reply, 404, "Class not found.");
      if (found.status !== "live") return fail(reply, 409, "This class is not running.");
      const body: any = req.body || {};
      const now = new Date();
      const startedAt = found.startedAt || now;
      // If the tutor does not say, attendance follows what the server saw.
      let attendance: "present" | "late" | "absent";
      if (["present", "late", "absent"].includes(body.attendance)) attendance = body.attendance;
      else if (!found.studentJoinedAt) attendance = "absent";
      else if (found.studentJoinedAt.getTime() - startedAt.getTime() > LATE_AFTER_MINUTES * 60_000) attendance = "late";
      else attendance = "present";

      found.status = "completed";
      found.endedAt = now;
      found.durationSeconds = Math.max(0, Math.round((now.getTime() - startedAt.getTime()) / 1000));
      found.attendance = attendance;
      found.tutorNotes = cleanText(body.notes, 1000);
      if (!found.tutorLeftAt || found.tutorLeftAt < (found.tutorJoinedAt || startedAt)) found.tutorLeftAt = now;
      if (found.studentJoinedAt && (!found.studentLeftAt || found.studentLeftAt < found.studentJoinedAt)) found.studentLeftAt = now;
      await found.save();
      if (isLiveKitConfigured()) {
        try {
          await closeRoom(found.roomName);
        } catch (err) {
          req.log.warn({ err }, "LiveKit room was not closed; it empties itself when everyone leaves");
        }
      }
      return reply.send({ success: true, data: serialize(found, who.role) });
    } catch (err) {
      req.log.error({ err }, "end live class failed");
      return fail(reply, 500, "Could not end the class.");
    }
  });

  // A shared class file, by the long random name it was stored under. No sign-in: a phone's browser
  // or PDF viewer opens it directly, and the name cannot be guessed.
  app.get("/live-classes/file/:name", async (req, reply) => {
    const found = await findClassFile(String((req.params as any).name || ""));
    if (!found) return fail(reply, 404, "File not found.");
    return reply
      .header("Content-Type", found.mime)
      .header("Content-Length", found.size)
      .header("Content-Disposition", `inline; filename="tutvex-class-file${found.path.slice(found.path.lastIndexOf("."))}"`)
      .header("X-Content-Type-Options", "nosniff")
      .header("Cache-Control", "private, max-age=86400")
      .send(fs.createReadStream(found.path));
  });

  // Share a PDF or picture in a running class. Returns where the other side can fetch it.
  app.post("/live-classes/:id/files", participant, async (req, reply) => {
    try {
      const who = caller(req);
      const found = await findForCaller((req.params as any).id, who);
      if (!found) return fail(reply, 404, "Class not found.");
      if (found.status !== "live") return fail(reply, 409, "Files can be shared only while the class is running.");
      // The tutor's saved board notes are never refused for being one file too many: they are the
      // one thing a student must be able to get after class.
      const isNotes = who.role === "tutor" && String((req.query as any)?.notes || "") === "1";
      if (found.files.length >= MAX_FILES_PER_CLASS + (isNotes ? 10 : 0)) return fail(reply, 409, "This class already has the maximum number of files.");
      const part = await (req as any).file();
      if (!part) return fail(reply, 400, "No file was sent.");
      const mime = String(part.mimetype || "").toLowerCase();
      const ext = FILE_TYPES[mime];
      if (!ext) return fail(reply, 415, "Only PDF, JPG, PNG and WEBP files can be shared.");
      const buffer: Buffer = await part.toBuffer();
      if (part.file?.truncated) return fail(reply, 413, "The file is larger than 10 MB.");
      if (!buffer.length) return fail(reply, 400, "The file is empty.");
      const original = cleanText(part.filename, 120).replace(/[^\w.\- ]/g, "_") || `file${ext}`;
      const safeName = original.toLowerCase().endsWith(ext) || (ext === ".jpg" && /\.jpe?g$/i.test(original)) ? original : `${original}${ext}`;
      if (!looksLike(buffer, ext)) return fail(reply, 415, "That file is not a real PDF or picture.");
      // Kept on this server, so it can always be opened and downloaded later.
      const stored = await storeClassFile(buffer, ext);
      const proto = String(req.headers["x-forwarded-proto"] || req.protocol || "https").split(",")[0].trim();
      const base = (process.env.PUBLIC_API_URL || `${proto}://${req.headers.host}/api/v1`).replace(/\/+$/, "");
      const file = {
        name: safeName,
        url: `${base}/live-classes/file/${stored}`,
        mime,
        size: buffer.length,
        uploadedBy: who.role === "tutor" ? ("tutor" as const) : ("parent" as const),
        uploadedAt: new Date(),
      };
      await LiveClass.updateOne({ _id: found._id }, { $push: { files: file } });
      return reply.status(201).send({ success: true, data: file });
    } catch (err: any) {
      if (err?.code === "FST_REQ_FILE_TOO_LARGE") return fail(reply, 413, "The file is larger than 10 MB.");
      req.log.error({ err }, "live class file upload failed");
      return fail(reply, 500, "Could not share the file.");
    }
  });
}
