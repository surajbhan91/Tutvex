import { Schema, model, Document, Types } from "mongoose";

/*
 * A tutor's demo video and highest-qualification documents. Kept in a collection of its own so
 * the existing users collection is not touched. The files themselves live on this server's disk
 * (see services/tutorFiles.ts); only their stored names are kept here.
 */

export interface IQualificationDoc {
  id: string;
  title: string; // e.g. "M.Sc. Physics degree"
  file: string; // stored name
  originalName: string;
  mime: string;
  size: number;
  uploadedAt: Date;
}

export interface ITutorMedia extends Document {
  tutorId: Types.ObjectId;
  demoVideo?: { file: string; mime: string; size: number; uploadedAt: Date } | null;
  highestQualification: string; // e.g. "M.Sc. Physics, Allahabad University, 2021"
  qualificationDocs: IQualificationDoc[];
  createdAt?: Date;
  updatedAt?: Date;
}

const QualificationDocSchema = new Schema<IQualificationDoc>(
  {
    id: { type: String, required: true },
    title: { type: String, default: "" },
    file: { type: String, required: true },
    originalName: { type: String, default: "" },
    mime: { type: String, required: true },
    size: { type: Number, required: true },
    uploadedAt: { type: Date, required: true },
  },
  { _id: false }
);

const TutorMediaSchema = new Schema<ITutorMedia>(
  {
    tutorId: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    demoVideo: {
      type: new Schema(
        {
          file: { type: String, required: true },
          mime: { type: String, required: true },
          size: { type: Number, required: true },
          uploadedAt: { type: Date, required: true },
        },
        { _id: false }
      ),
      default: null,
    },
    highestQualification: { type: String, default: "" },
    qualificationDocs: { type: [QualificationDocSchema], default: [] },
  },
  { timestamps: true }
);

export default model<ITutorMedia>("TutorMedia", TutorMediaSchema);
