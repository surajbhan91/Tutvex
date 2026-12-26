import ChatbotLead from "../models/ChatbotLead.model";
import { decide, LeadState } from "./chatbot.engine";
import { BotRole } from "../data/chatbotKnowledge";

type ChatInput = {
  message: string;
  sessionId: string;
};

/**
 * Loads the visitor's lead, lets the engine decide the reply, and saves what
 * the engine learned (name / role / phone / counters).
 *
 * All conversation logic lives in chatbot.engine.ts; all answers live in
 * data/chatbotKnowledge.ts.
 */
export const getChatbotTurn = async ({
  message,
  sessionId,
}: ChatInput): Promise<{ reply: string; role: BotRole }> => {
  const lead = await ChatbotLead.findOne({ sessionId });

  const state: LeadState | null = lead
    ? {
        name: lead.name || undefined,
        role: lead.role || "guest",
        phone: lead.phone || undefined,
        completed: !!lead.completed,
        nameAsks: lead.nameAsks ?? 0,
        roleAsks: lead.roleAsks ?? 0,
        phoneAsks: lead.phoneAsks ?? 0,
        fallbackStreak: lead.fallbackStreak ?? 0,
        lang: lead.lang || undefined,
        lastAsk: lead.lastAsk || undefined,
      }
    : null;

  const { reply, patch } = decide(state, message || "");

  if (!lead) {
    await ChatbotLead.create({ sessionId, role: "guest", ...patch });
  } else if (Object.keys(patch).length > 0) {
    Object.assign(lead, patch);
    await lead.save();
  }

  return { reply, role: patch.role || state?.role || "guest" };
};

/** Kept for callers that only need the text. */
export const getChatbotReply = async (input: ChatInput): Promise<string> =>
  (await getChatbotTurn(input)).reply;
