import { Schema, model, Document, Types } from "mongoose";

export const WEEK_DAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
] as const;

export type WeekDay = (typeof WEEK_DAYS)[number];

export interface IDayAvailability {
  day: WeekDay;
  isAvailable: boolean;
  startTime: string; // "HH:mm"
  endTime: string; // "HH:mm"
}

export interface ITutorSchedule extends Document {
  tutorId: Types.ObjectId;
  weekly: IDayAvailability[];
  timeOff: string[]; // "YYYY-MM-DD" calendar dates, no time zone
  createdAt?: Date;
  updatedAt?: Date;
}

const DayAvailabilitySchema = new Schema<IDayAvailability>(
  {
    day: { type: String, enum: WEEK_DAYS, required: true },
    isAvailable: { type: Boolean, required: true, default: false },
    startTime: { type: String, required: true, default: "15:00" },
    endTime: { type: String, required: true, default: "21:00" },
  },
  { _id: false }
);

const TutorScheduleSchema = new Schema<ITutorSchedule>(
  {
    // unique: true already creates the index
    tutorId: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    weekly: { type: [DayAvailabilitySchema], default: [] },
    timeOff: { type: [String], default: [] },
  },
  { timestamps: true }
);

export default model<ITutorSchedule>("TutorSchedule", TutorScheduleSchema);
