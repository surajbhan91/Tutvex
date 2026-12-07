import { Schema, model, Document, Types } from "mongoose";

export type DoubtExpertInterestStatus =
  | "pending"
  | "shortlisted"
  | "approved"
  | "rejected";

export interface IDoubtExpertInterest extends Document {
  leadId: Types.ObjectId;
  tutorId: Types.ObjectId;
  message?: string;
  availability?: string;
  status: DoubtExpertInterestStatus;
  adminNote?: string;
  reviewedBy?: string;
  reviewedAt?: Date;
  createdAt?: Date;
  updatedAt?: Date;
}

const DoubtExpertInterestSchema = new Schema<IDoubtExpertInterest>(
  {
    leadId: {
      type: Schema.Types.ObjectId,
      ref: "StudentLead",
      required: true,
    },
    tutorId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    message: {
      type: String,
      trim: true,
      maxlength: 1000,
    },
    availability: {
      type: String,
      trim: true,
      maxlength: 200,
    },
    status: {
      type: String,
      enum: ["pending", "shortlisted", "approved", "rejected"],
      default: "pending",
      index: true,
    },
    adminNote: {
      type: String,
      trim: true,
      maxlength: 1000,
    },
    reviewedBy: {
      type: String,
    },
    reviewedAt: {
      type: Date,
    },
  },
  { timestamps: true }
);

// Prevent duplicate interests from the same tutor on the same lead
DoubtExpertInterestSchema.index({ leadId: 1, tutorId: 1 }, { unique: true });
DoubtExpertInterestSchema.index({ tutorId: 1, createdAt: -1 });
DoubtExpertInterestSchema.index({ status: 1, createdAt: -1 });

export default model<IDoubtExpertInterest>(
  "DoubtExpertInterest",
  DoubtExpertInterestSchema
);
