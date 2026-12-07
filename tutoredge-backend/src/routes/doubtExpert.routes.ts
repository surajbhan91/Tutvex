import { FastifyInstance } from "fastify";
import { doubtExpertController } from "../controllers/doubtExpert.controller";
import { authMiddleware, roleMiddleware } from "../middlewares/auth";

export default async function doubtExpertRoutes(app: FastifyInstance) {
  // Tutor routes (Doubt Expert role gated inside controller)
  app.get(
    "/doubt-expert/leads",
    { preHandler: [authMiddleware, roleMiddleware(["tutor"])] },
    doubtExpertController.getDoubtExpertLeads
  );

  app.post(
    "/doubt-expert/leads/:leadId/interest",
    { preHandler: [authMiddleware, roleMiddleware(["tutor"])] },
    doubtExpertController.expressInterest
  );

  app.get(
    "/doubt-expert/my-interests",
    { preHandler: [authMiddleware, roleMiddleware(["tutor"])] },
    doubtExpertController.getMyInterests
  );

  // Admin routes for Doubt Expert role assignment & interest review
  app.patch(
    "/admin/tutors/:tutorId/doubt-expert",
    { preHandler: [authMiddleware, roleMiddleware(["admin"])] },
    doubtExpertController.toggleTutorDoubtExpertRole
  );

  app.get(
    "/admin/doubt-experts/tutors",
    { preHandler: [authMiddleware, roleMiddleware(["admin"])] },
    doubtExpertController.getDoubtExpertTutors
  );

  app.get(
    "/admin/doubt-experts/interests",
    { preHandler: [authMiddleware, roleMiddleware(["admin"])] },
    doubtExpertController.getAllDoubtExpertInterests
  );

  app.patch(
    "/admin/doubt-experts/interests/:interestId",
    { preHandler: [authMiddleware, roleMiddleware(["admin"])] },
    doubtExpertController.updateInterestStatus
  );
}
