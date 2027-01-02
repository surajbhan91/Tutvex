import { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { authMiddleware, roleMiddleware } from "../middlewares/auth";
import TutorSchedule, { IDayAvailability, WEEK_DAYS } from "../models/TutorSchedule";

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_TIME_OFF = 366;

// A tutor who has never saved a schedule gets every day unavailable, so nothing
// is shown as bookable until they set their own hours.
function defaultWeekly(): IDayAvailability[] {
  return WEEK_DAYS.map((day) => ({
    day,
    isAvailable: false,
    startTime: "15:00",
    endTime: "21:00",
  }));
}

// Always return all seven days in order, whatever is stored.
function normalizeWeekly(stored: IDayAvailability[] | undefined): IDayAvailability[] {
  const byDay = new Map((stored || []).map((d) => [d.day, d]));
  return defaultWeekly().map((fallback) => {
    const saved = byDay.get(fallback.day);
    return saved
      ? {
          day: fallback.day,
          isAvailable: !!saved.isAvailable,
          startTime: saved.startTime,
          endTime: saved.endTime,
        }
      : fallback;
  });
}

function isRealDate(value: string): boolean {
  if (!DATE_RE.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return (
    date.getUTCFullYear() === y &&
    date.getUTCMonth() === m - 1 &&
    date.getUTCDate() === d
  );
}

export default async function scheduleRoutes(app: FastifyInstance) {
  const guard = { preHandler: [authMiddleware, roleMiddleware(["tutor"])] };

  app.get("/tutor/schedule", guard, async (req: FastifyRequest, reply: FastifyReply) => {
    try {
      const tutorId = (req as any).user.id;
      const schedule = await TutorSchedule.findOne({ tutorId }).lean();

      return reply.send({
        success: true,
        data: {
          weekly: normalizeWeekly(schedule?.weekly),
          timeOff: [...(schedule?.timeOff || [])].sort(),
          // There is no per-date session/booking model yet, so there is nothing
          // real to return here. Kept in the response so the calendar can show
          // bookings as soon as one exists.
          bookings: [] as string[],
          saved: !!schedule,
        },
      });
    } catch (err) {
      req.log.error({ err }, "getTutorSchedule failed");
      return reply.status(500).send({ success: false, message: "Failed to load schedule" });
    }
  });

  app.put("/tutor/schedule", guard, async (req: FastifyRequest, reply: FastifyReply) => {
    try {
      const tutorId = (req as any).user.id;
      const body = (req.body || {}) as { weekly?: unknown; timeOff?: unknown };

      if (!Array.isArray(body.weekly) || !Array.isArray(body.timeOff)) {
        return reply
          .status(400)
          .send({ success: false, message: "weekly and timeOff must be arrays" });
      }

      const seen = new Set<string>();
      const weekly: IDayAvailability[] = [];
      for (const raw of body.weekly as any[]) {
        const day = raw?.day;
        if (!WEEK_DAYS.includes(day) || seen.has(day)) {
          return reply.status(400).send({ success: false, message: "Invalid day in weekly" });
        }
        seen.add(day);

        const startTime = String(raw.startTime ?? "");
        const endTime = String(raw.endTime ?? "");
        if (!TIME_RE.test(startTime) || !TIME_RE.test(endTime)) {
          return reply
            .status(400)
            .send({ success: false, message: `Invalid time for ${day}` });
        }
        const isAvailable = raw.isAvailable === true;
        if (isAvailable && startTime >= endTime) {
          return reply.status(400).send({
            success: false,
            message: `End time must be after start time for ${day}`,
          });
        }
        weekly.push({ day, isAvailable, startTime, endTime });
      }

      const timeOffRaw = body.timeOff as unknown[];
      if (timeOffRaw.length > MAX_TIME_OFF) {
        return reply.status(400).send({ success: false, message: "Too many time-off dates" });
      }
      for (const value of timeOffRaw) {
        if (typeof value !== "string" || !isRealDate(value)) {
          return reply
            .status(400)
            .send({ success: false, message: "timeOff dates must be YYYY-MM-DD" });
        }
      }
      const timeOff = [...new Set(timeOffRaw as string[])].sort();

      const schedule = await TutorSchedule.findOneAndUpdate(
        { tutorId },
        { $set: { weekly: normalizeWeekly(weekly), timeOff } },
        { new: true, upsert: true, setDefaultsOnInsert: true }
      ).lean();

      return reply.send({
        success: true,
        data: {
          weekly: normalizeWeekly(schedule?.weekly),
          timeOff: schedule?.timeOff || [],
          bookings: [] as string[],
          saved: true,
        },
      });
    } catch (err) {
      req.log.error({ err }, "updateTutorSchedule failed");
      return reply.status(500).send({ success: false, message: "Failed to save schedule" });
    }
  });
}
