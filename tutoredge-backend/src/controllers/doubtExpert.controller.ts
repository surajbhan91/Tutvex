import { FastifyRequest, FastifyReply } from "fastify";
import { Types } from "mongoose";
import User from "../models/User";
import StudentLead from "../models/StudentLead";
import DoubtExpertInterest from "../models/DoubtExpertInterest";

const isInternationalLeadFilter = {
  $or: [
    { leadRoleType: "doubt_expert" },
    { "location.country": { $exists: true, $nin: ["", "India", "india", null] } },
  ],
};

export const doubtExpertController = {
  /**
   * GET /doubt-expert/leads
   * Tutor: Get other-country / Doubt Expert leads (ONLY if admin enabled isDoubtExpert)
   */
  async getDoubtExpertLeads(req: FastifyRequest, reply: FastifyReply) {
    try {
      const tutorId = (req as any).user?.id;

      const tutor = await User.findOne({ _id: tutorId, role: "tutor" })
        .select("isDoubtExpert doubtExpertApprovedAt subjects fullName")
        .lean();

      if (!tutor) {
        return reply.status(404).send({ success: false, message: "Tutor not found" });
      }

      if (!tutor.isDoubtExpert) {
        return reply.status(403).send({
          success: false,
          code: "DOUBT_EXPERT_LOCKED",
          message:
            "Access restricted. Only tutors assigned by Admin to the Doubt Expert role can view Doubt Expert leads.",
        });
      }

      const leads = await StudentLead.find({
        status: { $nin: ["closed", "expired"] },
        ...isInternationalLeadFilter,
      })
        .select("-parentId -parentName -parentPhone -parentEmail")
        .sort({ availability: 1, createdAt: -1 })
        .limit(100)
        .lean();

      const interests = await DoubtExpertInterest.find({
        tutorId: new Types.ObjectId(tutorId),
      }).lean();

      const interestByLeadId = new Map<string, any>();
      interests.forEach((item: any) => {
        interestByLeadId.set(String(item.leadId), item);
      });

      const data = leads.map((lead: any) => {
        const interest = interestByLeadId.get(String(lead._id));
        return {
          ...lead,
          myInterest: interest
            ? {
                _id: interest._id,
                status: interest.status,
                message: interest.message,
                availability: interest.availability,
                adminNote: interest.adminNote,
                createdAt: interest.createdAt,
                reviewedAt: interest.reviewedAt,
              }
            : null,
        };
      });

      return reply.status(200).send({ success: true, data });
    } catch (error: any) {
      return reply.status(500).send({ success: false, message: error.message });
    }
  },

  /**
   * POST /doubt-expert/leads/:leadId/interest
   * Tutor: Express interest in an international Doubt Expert lead (sent to Admin Panel)
   */
  async expressInterest(req: FastifyRequest, reply: FastifyReply) {
    try {
      const tutorId = (req as any).user?.id;
      const { leadId } = req.params as { leadId: string };
      const { message, availability } = (req.body as {
        message?: string;
        availability?: string;
      }) || {};

      if (!Types.ObjectId.isValid(leadId)) {
        return reply.status(400).send({ success: false, message: "Invalid lead ID" });
      }

      const tutor = await User.findOne({ _id: tutorId, role: "tutor" })
        .select("isDoubtExpert")
        .lean();

      if (!tutor || !tutor.isDoubtExpert) {
        return reply.status(403).send({
          success: false,
          code: "DOUBT_EXPERT_LOCKED",
          message:
            "Access restricted. Only Admin-approved Doubt Experts can express interest in these leads.",
        });
      }

      const lead = await StudentLead.findById(leadId).lean();
      if (!lead) {
        return reply.status(404).send({ success: false, message: "Lead not found" });
      }

      const isDoubtExpertLead =
        lead.leadRoleType === "doubt_expert" ||
        (lead.location?.country &&
          lead.location.country.trim() !== "" &&
          lead.location.country.trim().toLowerCase() !== "india");

      if (!isDoubtExpertLead) {
        return reply.status(400).send({
          success: false,
          message: "This lead is not a Doubt Expert international lead.",
        });
      }

      if (
        lead.availability === "already_filled" ||
        lead.status === "closed" ||
        lead.status === "expired"
      ) {
        return reply.status(400).send({
          success: false,
          message: "This lead is no longer accepting interest.",
        });
      }

      const existing = await DoubtExpertInterest.findOne({
        leadId: new Types.ObjectId(leadId),
        tutorId: new Types.ObjectId(tutorId),
      });

      if (existing) {
        return reply.status(400).send({
          success: false,
          message: "You have already submitted interest for this lead.",
        });
      }

      const interest = await DoubtExpertInterest.create({
        leadId: new Types.ObjectId(leadId),
        tutorId: new Types.ObjectId(tutorId),
        message: message?.trim() || "",
        availability: availability?.trim() || "",
        status: "pending",
      });

      return reply.status(201).send({
        success: true,
        data: interest,
        message: "Interest sent to Admin Panel for Doubt Expert review!",
      });
    } catch (error: any) {
      return reply.status(500).send({ success: false, message: error.message });
    }
  },

  /**
   * GET /doubt-expert/my-interests
   * Tutor: View all interests they sent for Doubt Expert leads
   */
  async getMyInterests(req: FastifyRequest, reply: FastifyReply) {
    try {
      const tutorId = (req as any).user?.id;

      const tutor = await User.findOne({ _id: tutorId, role: "tutor" })
        .select("isDoubtExpert")
        .lean();

      if (!tutor || !tutor.isDoubtExpert) {
        return reply.status(403).send({
          success: false,
          code: "DOUBT_EXPERT_LOCKED",
          message: "Access restricted to Admin-approved Doubt Experts.",
        });
      }

      const interests = await DoubtExpertInterest.find({
        tutorId: new Types.ObjectId(tutorId),
      })
        .populate({
          path: "leadId",
          select: "-parentId -parentName -parentPhone -parentEmail",
        })
        .sort({ createdAt: -1 })
        .lean();

      return reply.status(200).send({ success: true, data: interests });
    } catch (error: any) {
      return reply.status(500).send({ success: false, message: error.message });
    }
  },

  /**
   * PATCH /admin/tutors/:tutorId/doubt-expert
   * Admin: Assign or remove a tutor from the Doubt Expert role
   */
  async toggleTutorDoubtExpertRole(req: FastifyRequest, reply: FastifyReply) {
    try {
      const { tutorId } = req.params as { tutorId: string };
      const { isDoubtExpert } = (req.body as { isDoubtExpert: boolean }) || {};

      if (!Types.ObjectId.isValid(tutorId)) {
        return reply.status(400).send({ success: false, message: "Invalid tutorId" });
      }

      if (typeof isDoubtExpert !== "boolean") {
        return reply
          .status(400)
          .send({ success: false, message: "isDoubtExpert boolean is required" });
      }

      const tutor = await User.findOneAndUpdate(
        { _id: tutorId, role: "tutor" },
        {
          $set: {
            isDoubtExpert,
            doubtExpertApprovedAt: isDoubtExpert ? new Date() : null,
          },
        },
        { new: true }
      )
        .select("-password")
        .lean();

      if (!tutor) {
        return reply.status(404).send({ success: false, message: "Tutor not found" });
      }

      return reply.status(200).send({
        success: true,
        data: tutor,
        message: isDoubtExpert
          ? "Tutor added to Doubt Expert role"
          : "Tutor removed from Doubt Expert role",
      });
    } catch (error: any) {
      return reply.status(500).send({ success: false, message: error.message });
    }
  },

  /**
   * GET /admin/doubt-experts/tutors
   * Admin: List tutors for Doubt Expert role assignment
   */
  async getDoubtExpertTutors(req: FastifyRequest, reply: FastifyReply) {
    try {
      const tutors = await User.find({ role: "tutor" })
        .select(
          "fullName email phone subjects classesTaught qualification yearsOfExperience status isProfileComplete isDoubtExpert doubtExpertApprovedAt location createdAt"
        )
        .sort({ isDoubtExpert: -1, createdAt: -1 })
        .lean();

      return reply.status(200).send({ success: true, data: tutors });
    } catch (error: any) {
      return reply.status(500).send({ success: false, message: error.message });
    }
  },

  /**
   * GET /admin/doubt-experts/interests
   * Admin: List all Doubt Expert lead interests sent by tutors
   */
  async getAllDoubtExpertInterests(req: FastifyRequest, reply: FastifyReply) {
    try {
      const { status } = (req.query as { status?: string }) || {};
      const filter: any = {};
      if (status && status !== "all") {
        filter.status = status;
      }

      const interests = await DoubtExpertInterest.find(filter)
        .populate(
          "tutorId",
          "fullName email phone subjects classesTaught qualification yearsOfExperience location profileImage isDoubtExpert"
        )
        .populate("leadId")
        .sort({ createdAt: -1 })
        .lean();

      return reply.status(200).send({ success: true, data: interests });
    } catch (error: any) {
      return reply.status(500).send({ success: false, message: error.message });
    }
  },

  /**
   * PATCH /admin/doubt-experts/interests/:interestId
   * Admin: Shortlist / Approve / Reject a Doubt Expert lead interest
   */
  async updateInterestStatus(req: FastifyRequest, reply: FastifyReply) {
    try {
      const adminId = (req as any).user?.id;
      const { interestId } = req.params as { interestId: string };
      const { status, adminNote } = (req.body as {
        status: "pending" | "shortlisted" | "approved" | "rejected";
        adminNote?: string;
      }) || {};

      if (!Types.ObjectId.isValid(interestId)) {
        return reply.status(400).send({ success: false, message: "Invalid interestId" });
      }

      const allowed = ["pending", "shortlisted", "approved", "rejected"];
      if (!status || !allowed.includes(status)) {
        return reply.status(400).send({ success: false, message: "Invalid status" });
      }

      const updateFields: any = {
        status,
        reviewedBy: adminId,
        reviewedAt: new Date(),
      };
      if (adminNote !== undefined) {
        updateFields.adminNote = adminNote;
      }

      const updated = await DoubtExpertInterest.findByIdAndUpdate(
        interestId,
        { $set: updateFields },
        { new: true }
      )
        .populate(
          "tutorId",
          "fullName email phone subjects qualification yearsOfExperience location profileImage isDoubtExpert"
        )
        .populate("leadId")
        .lean();

      if (!updated) {
        return reply.status(404).send({ success: false, message: "Interest record not found" });
      }

      return reply.status(200).send({
        success: true,
        data: updated,
        message: `Interest marked as ${status}`,
      });
    } catch (error: any) {
      return reply.status(500).send({ success: false, message: error.message });
    }
  },
};
