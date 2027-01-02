import { FastifyInstance } from "fastify";
import StudentController from "../controllers/student.controller";
import { authMiddleware, roleMiddleware } from "../middlewares/auth";

export default async function studentRoutes(app: FastifyInstance) {
  app.get(
    "/student/assignments-quizzes",
    {
      preHandler: [authMiddleware, roleMiddleware(["student"])],
      schema: {
        tags: ["Student"],
        summary: "Get student's upcoming and completed assignments & quizzes",
        querystring: {
          type: "object",
          properties: {
            status: { type: "string", enum: ["upcoming", "completed"] },
            page: { type: "integer", minimum: 1, default: 1 },
            limit: { type: "integer", minimum: 1, default: 10 }
          }
        },
        response: {
          200: {
            type: "object"
          }
        }
      }
    },
    (req, reply) => StudentController.getAssignmentsQuizzes(req, reply)
  );

// ✅ POST assignment submission (file upload)
 app.post(
    "/student/assignments/:assignmentId/submit",
    {
      preHandler: [
        authMiddleware,
        roleMiddleware(["student", "parent"]),
      ],
    },
    StudentController.submitAssignment
  );

  // /tutor/student-assignments/:id/check

  app.post(
    "/tutor/student-assignments/:id/check",
    {
      // Only the tutor marks work as checked (the handler also checks it is their own student).
      preHandler: [authMiddleware, roleMiddleware(["tutor"])],
    },
    StudentController.checkAssignment
  );

  // 🔥 GET PARENT STUDENTS
 
}
