import { Schema, model, Document, Types } from "mongoose";
import { WEEK_DAYS, WeekDay } from "./TutorSchedule";

/*
 * The weekly class timetable a tutor makes for their students: which subject, on which day, at
 * what time, for which student. (TutorSchedule is different: it is only the hours a tutor is free.)
 */

export interface ITimetableEntry {
  id: string;
  day: WeekDay;
  startTime: string; // "HH:mm"
  endTime: string; // "HH:mm"
  subject: string;
  topic: string; // what the course covers in this slot, optional
  /** The assigned ParentRequest this slot is for; null = for every student of this tutor. */
  requestId: Types.ObjectId | null;
}

export interface ITutorTimetable extends Document {
  tutorId: Types.ObjectId;
  entries: ITimetableEntry[];
  createdAt?: Date;
  updatedAt?: Date;
}

const EntrySchema = new Schema<ITimetableEntry>(
  {
    id: { type: String, required: true },
    day: { type: String, enum: WEEK_DAYS, required: true },
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
    subject: { type: String, required: true },
    topic: { type: String, default: "" },
    requestId: { type: Schema.Types.ObjectId, ref: "ParentRequest", default: null },
  },
  { _id: false }
);

const TutorTimetableSchema = new Schema<ITutorTimetable>(
  {
    tutorId: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    entries: { type: [EntrySchema], default: [] },
  },
  { timestamps: true }
);

export default model<ITutorTimetable>("TutorTimetable", TutorTimetableSchema);
