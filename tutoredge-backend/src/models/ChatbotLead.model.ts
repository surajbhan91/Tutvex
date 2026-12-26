import mongoose, { Schema, Document, Model } from "mongoose";

/**
 * 🔹 TypeScript interface
 */
export interface IChatbotLead {
  sessionId: string;
  name?: string;
  role: "guest" | "parent" | "student" | "tutor" | "admin";
  phone?: string;
  completed: boolean;
  /** How many times the bot has asked for each detail (it stops after two). */
  nameAsks?: number;
  roleAsks?: number;
  phoneAsks?: number;
  /** Consecutive messages the bot could not answer. */
  fallbackStreak?: number;
  lang?: "en" | "hi";
  /** The detail the bot asked for in its last reply. */
  lastAsk?: "name" | "role" | "phone" | "none";
  createdAt?: Date;
  updatedAt?: Date;
}

/**
 * 🔹 Mongoose Document type
 */
export interface ChatbotLeadDocument
  extends IChatbotLead,
    Document {}

/**
 * 🔹 Schema
 */
const ChatbotLeadSchema = new Schema<ChatbotLeadDocument>(
  {
    sessionId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },

    name: {
      type: String,
      trim: true,
    },

    role: {
      type: String,
      enum: ["guest", "parent", "student", "tutor", "admin"],
      default: "guest",
    },

    phone: {
      type: String,
      index: true,
    },

    completed: {
      type: Boolean,
      default: false,
    },
    nameAsks: { type: Number, default: 0 },
    roleAsks: { type: Number, default: 0 },
    phoneAsks: { type: Number, default: 0 },
    fallbackStreak: { type: Number, default: 0 },
    lang: { type: String, enum: ["en", "hi"] },
    lastAsk: { type: String, enum: ["name", "role", "phone", "none"] },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

/**
 * 🔹 Safe model export (prevents OverwriteModelError)
 */
const ChatbotLead: Model<ChatbotLeadDocument> =
  mongoose.models.ChatbotLead ||
  mongoose.model<ChatbotLeadDocument>("ChatbotLead", ChatbotLeadSchema);

export default ChatbotLead;
