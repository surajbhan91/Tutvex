import { Schema, model, Document, Types } from "mongoose";

// One scheduled one-to-one online class between a tutor and one child of a parent.
// It always hangs off the ParentRequest that assigned this tutor to this child, which is
// the only place the platform records "this tutor teaches this student".

export type LiveClassStatus = "scheduled" | "live" | "completed" | "cancelled";
export type LiveClassAttendance = "present" | "late" | "absent";

export interface ILiveClassFile {
  name: string;
  url: string;
  mime: string;
  size: number;
  uploadedBy: "tutor" | "parent";
  uploadedAt: Date;
}

export interface ILiveClass extends Document {
  parentRequest: Types.ObjectId;
  tutor: Types.ObjectId;
  parent: Types.ObjectId;
  student: Types.ObjectId | null;
  studentName: string;
  subject: string;
  topic: string;
  scheduledAt: Date;
  durationMinutes: number;
  status: LiveClassStatus;
  roomName: string;
  startedAt: Date | null;
  endedAt: Date | null;
  durationSeconds: number;
  tutorJoinedAt: Date | null;
  tutorLeftAt: Date | null;
  studentJoinedAt: Date | null;
  studentLeftAt: Date | null;
  attendance: LiveClassAttendance | null;
  tutorNotes: string;
  cancelReason: string;
  files: ILiveClassFile[];
  createdAt: Date;
  updatedAt: Date;
}

const FileSchema = new Schema<ILiveClassFile>(
  {
    name: { type: String, required: true },
    url: { type: String, required: true },
    mime: { type: String, required: true },
    size: { type: Number, default: 0 },
    uploadedBy: { type: String, enum: ["tutor", "parent"], required: true },
    uploadedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const LiveClassSchema = new Schema<ILiveClass>(
  {
    parentRequest: { type: Schema.Types.ObjectId, ref: "ParentRequest", required: true },
    tutor: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    parent: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    student: { type: Schema.Types.ObjectId, ref: "Student", default: null },
    studentName: { type: String, required: true, trim: true },
    subject: { type: String, required: true, trim: true, maxlength: 80 },
    topic: { type: String, default: "", trim: true, maxlength: 200 },
    scheduledAt: { type: Date, required: true, index: true },
    durationMinutes: { type: Number, required: true, min: 15, max: 180 },
    status: {
      type: String,
      enum: ["scheduled", "live", "completed", "cancelled"],
      default: "scheduled",
      index: true,
    },
    // Random and never shown to users; a LiveKit token is still needed to enter the room.
    roomName: { type: String, required: true, unique: true },
    startedAt: { type: Date, default: null },
    endedAt: { type: Date, default: null },
    durationSeconds: { type: Number, default: 0 },
    tutorJoinedAt: { type: Date, default: null },
    tutorLeftAt: { type: Date, default: null },
    studentJoinedAt: { type: Date, default: null },
    studentLeftAt: { type: Date, default: null },
    attendance: { type: String, enum: ["present", "late", "absent", null], default: null },
    tutorNotes: { type: String, default: "", maxlength: 1000 },
    cancelReason: { type: String, default: "", maxlength: 300 },
    files: { type: [FileSchema], default: [] },
  },
  { timestamps: true }
);

LiveClassSchema.index({ tutor: 1, scheduledAt: -1 });
LiveClassSchema.index({ parent: 1, scheduledAt: -1 });

export default model<ILiveClass>("LiveClass", LiveClassSchema);
