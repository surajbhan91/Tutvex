import { FastifyInstance } from "fastify";
import { AdminChatbotController } from "../controllers/adminChatbot.controller";
import { authMiddleware, roleMiddleware } from "../middlewares/auth";

export default async function adminChatbotRoutes(app: FastifyInstance) {
  const controller = new AdminChatbotController();

  // Chatbot leads and chats contain names and phone numbers: admin only.
  const adminOnly = { preHandler: [authMiddleware, roleMiddleware(["admin"])] };

  app.get(
    "/leads",
    adminOnly,
    controller.getAllLeads.bind(controller)
  );

  app.get<{ Params: { sessionId: string } }>(
    "/chat/:sessionId",
    adminOnly,
    controller.getChatBySession.bind(controller)
  );

  app.get<{ Querystring: { phone: string } }>(
    "/search",
    adminOnly,
    controller.searchByPhone.bind(controller)
  );
}
