import crypto from "crypto";
import fs from "fs";
import { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { Types } from "mongoose";
import { authMiddleware, roleMiddleware } from "../middlewares/auth";
import TutorMedia, { ITutorMedia } from "../models/TutorMedia";
import User from "../models/User";
import {
  MAX_VIDEO_BYTES,
  VIDEO_CHUNK_BYTES,
  appendVideoChunk,
  docExtFor,
  docLinkIsValid,
  findDoc,
  findVideo,
  finishVideoUpload,
  parseRange,
  removeDoc,
  removeVideo,
  signDocLink,
  startVideoUpload,
  storeDoc,
  videoExtFor,
} from "../services/tutorFiles";

// A tutor's demo video and highest-qualification documents, stored on this server.
//
//   tutor : uploads, replaces and removes their own video and documents
//   anyone: may watch a tutor's demo video (it is part of the public profile)
//   admin : may see a tutor's qualification documents, to verify them
// Qualification documents are never public: they are read only through a link signed here for
// the tutor or an admin, which stops working after a few minutes.

const MAX_DOCS = 5;

function fail(reply: FastifyReply, status: number, message: string) {
  return reply.status(status).send({ success: false, message });
}

function cleanText(value: unknown, max: number): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

function apiBase(req: FastifyRequest): string {
  const proto = String(req.headers["x-forwarded-proto"] || req.protocol || "https").split(",")[0].trim();
  return (process.env.PUBLIC_API_URL || `${proto}://${req.headers.host}/api/v1`).replace(/\/+$/, "");
}

function videoOf(media: Pick<ITutorMedia, "demoVideo"> | null, base: string) {
  const video = media?.demoVideo;
  return video?.file ? { url: `${base}/tutor-media/video/${video.file}`, size: video.size, uploadedAt: video.uploadedAt } : null;
}

/** What the tutor (or an admin) sees: includes fresh links to the private documents. */
function fullView(media: ITutorMedia | null, base: string) {
  return {
    demoVideo: videoOf(media, base),
    highestQualification: media?.highestQualification || "",
    qualificationDocs: (media?.qualificationDocs || []).map((doc) => ({
      id: doc.id,
      title: doc.title,
      name: doc.originalName,
      mime: doc.mime,
      size: doc.size,
      uploadedAt: doc.uploadedAt,
      url: `${base}/tutor-media/doc/${doc.file}?${signDocLink(doc.file)}`,
    })),
    limits: { videoBytes: MAX_VIDEO_BYTES, chunkBytes: VIDEO_CHUNK_BYTES, docs: MAX_DOCS },
  };
}

export default async function tutorMediaRoutes(app: FastifyInstance) {
  const tutorOnly = { preHandler: [authMiddleware, roleMiddleware(["tutor"])] };
  const adminOnly = { preHandler: [authMiddleware, roleMiddleware(["admin"])] };
  const me = (req: FastifyRequest) => String((req as any).user.id);

  app.get("/tutor/media", tutorOnly, async (req, reply) => {
    try {
      const media = await TutorMedia.findOne({ tutorId: me(req) });
      return reply.send({ success: true, data: fullView(media, apiBase(req)) });
    } catch (err) {
      req.log.error({ err }, "tutor media load failed");
      return fail(reply, 500, "Could not load your video and documents.");
    }
  });

  app.put("/tutor/media/qualification", tutorOnly, async (req, reply) => {
    try {
      const text = cleanText((req.body as any)?.highestQualification, 160);
      const media = await TutorMedia.findOneAndUpdate(
        { tutorId: me(req) },
        { $set: { highestQualification: text } },
        { new: true, upsert: true, setDefaultsOnInsert: true }
      );
      return reply.send({ success: true, data: fullView(media, apiBase(req)) });
    } catch (err) {
      req.log.error({ err }, "qualification save failed");
      return fail(reply, 500, "Could not save your qualification.");
    }
  });

  // ---- demo video: sent in pieces, because one request may not carry more than 10 MB ----

  app.post("/tutor/media/video/start", tutorOnly, async (req, reply) => {
    try {
      const body = (req.body || {}) as any;
      const size = Number(body.size);
      const ext = videoExtFor(String(body.mime || ""));
      if (!ext) return fail(reply, 415, "Choose an MP4 or WEBM video.");
      if (!Number.isInteger(size) || size <= 0) return fail(reply, 400, "The video is empty.");
      if (size > MAX_VIDEO_BYTES) return fail(reply, 413, `The video is larger than ${Math.round(MAX_VIDEO_BYTES / 1024 / 1024)} MB. Record a shorter one.`);
      const uploadId = await startVideoUpload(me(req), ext);
      return reply.send({ success: true, data: { uploadId, chunkBytes: VIDEO_CHUNK_BYTES } });
    } catch (err) {
      req.log.error({ err }, "video upload start failed");
      return fail(reply, 500, "Could not start the upload.");
    }
  });

  app.post("/tutor/media/video/chunk", tutorOnly, async (req, reply) => {
    try {
      const query = (req.query || {}) as any;
      const offset = Number(query.offset);
      if (!Number.isInteger(offset) || offset < 0) return fail(reply, 400, "Bad upload position.");
      if (!(req as any).isMultipart?.()) return fail(reply, 400, "No video data was sent.");
      const part = await (req as any).file();
      if (!part) return fail(reply, 400, "No video data was sent.");
      const chunk: Buffer = await part.toBuffer();
      if (part.file?.truncated || chunk.length > VIDEO_CHUNK_BYTES) return fail(reply, 413, "That piece is too large.");
      if (!chunk.length) return fail(reply, 400, "That piece is empty.");
      const result = await appendVideoChunk(me(req), String(query.uploadId || ""), offset, chunk);
      if (result.ok) return reply.send({ success: true, data: { received: result.received } });
      switch (result.reason) {
        case "offset":
          // The app resumes from what has really arrived.
          return reply.status(409).send({ success: false, message: "Upload is out of step.", data: { received: result.received } });
        case "too_big":
          return fail(reply, 413, "The video is too large.");
        case "not_video":
          return fail(reply, 415, "That file is not a real video.");
        default:
          return fail(reply, 404, "This upload was not found. Please start again.");
      }
    } catch (err) {
      req.log.error({ err }, "video chunk failed");
      return fail(reply, 500, "Could not upload the video.");
    }
  });

  app.post("/tutor/media/video/finish", tutorOnly, async (req, reply) => {
    try {
      const body = (req.body || {}) as any;
      const tutorId = me(req);
      const stored = await finishVideoUpload(tutorId, String(body.uploadId || ""), Number(body.size));
      if (!stored) return fail(reply, 409, "The video did not arrive completely. Please upload it again.");
      const before = await TutorMedia.findOne({ tutorId });
      const media = await TutorMedia.findOneAndUpdate(
        { tutorId },
        { $set: { demoVideo: { file: stored.name, mime: stored.mime, size: stored.size, uploadedAt: new Date() } } },
        { new: true, upsert: true, setDefaultsOnInsert: true }
      );
      // The replaced video is of no use to anyone any more.
      if (before?.demoVideo?.file && before.demoVideo.file !== stored.name) await removeVideo(before.demoVideo.file);
      return reply.send({ success: true, message: "Demo video saved.", data: fullView(media, apiBase(req)) });
    } catch (err) {
      req.log.error({ err }, "video finish failed");
      return fail(reply, 500, "Could not save the video.");
    }
  });

  app.delete("/tutor/media/video", tutorOnly, async (req, reply) => {
    try {
      const tutorId = me(req);
      const before = await TutorMedia.findOne({ tutorId });
      if (before?.demoVideo?.file) {
        const file = before.demoVideo.file;
        before.demoVideo = null;
        await before.save();
        await removeVideo(file);
      }
      return reply.send({ success: true, message: "Demo video removed.", data: fullView(before, apiBase(req)) });
    } catch (err) {
      req.log.error({ err }, "video delete failed");
      return fail(reply, 500, "Could not remove the video.");
    }
  });

  // ---- highest-qualification documents ----

  app.post("/tutor/media/qualification-docs", tutorOnly, async (req, reply) => {
    try {
      const tutorId = me(req);
      if (!(req as any).isMultipart?.()) return fail(reply, 400, "No file was sent.");
      const existing = await TutorMedia.findOne({ tutorId });
      if ((existing?.qualificationDocs.length || 0) >= MAX_DOCS) {
        return fail(reply, 409, `You can keep up to ${MAX_DOCS} documents. Remove one first.`);
      }
      const part = await (req as any).file();
      if (!part) return fail(reply, 400, "No file was sent.");
      const mime = String(part.mimetype || "").toLowerCase();
      const ext = docExtFor(mime);
      if (!ext) return fail(reply, 415, "Only PDF, JPG, PNG and WEBP files are accepted.");
      const buffer: Buffer = await part.toBuffer();
      if (part.file?.truncated) return fail(reply, 413, "The file is larger than 10 MB.");
      if (!buffer.length) return fail(reply, 400, "The file is empty.");
      const stored = await storeDoc(buffer, ext);
      if (!stored) return fail(reply, 415, "That file is not a real PDF or picture.");
      const title = cleanText(part.fields?.title?.value, 80);
      const doc = {
        id: crypto.randomBytes(8).toString("hex"),
        title,
        file: stored,
        originalName: cleanText(part.filename, 120).replace(/[^\w.\- ]/g, "_") || `document${ext}`,
        mime,
        size: buffer.length,
        uploadedAt: new Date(),
      };
      // The size condition makes two uploads at the same moment unable to pass the limit together.
      const media = await TutorMedia.findOneAndUpdate(
        { tutorId, [`qualificationDocs.${MAX_DOCS - 1}`]: { $exists: false } },
        { $push: { qualificationDocs: doc } },
        { new: true, upsert: !existing, setDefaultsOnInsert: true }
      ).catch(() => null);
      if (!media) {
        await removeDoc(stored);
        return fail(reply, 409, `You can keep up to ${MAX_DOCS} documents. Remove one first.`);
      }
      return reply.send({ success: true, message: "Document uploaded.", data: fullView(media, apiBase(req)) });
    } catch (err) {
      req.log.error({ err }, "qualification doc upload failed");
      return fail(reply, 500, "Could not upload the document.");
    }
  });

  app.delete("/tutor/media/qualification-docs/:docId", tutorOnly, async (req, reply) => {
    try {
      const tutorId = me(req);
      const docId = String((req.params as any).docId || "");
      const before = await TutorMedia.findOne({ tutorId });
      const doc = before?.qualificationDocs.find((d) => d.id === docId);
      if (!before || !doc) return fail(reply, 404, "Document not found.");
      const media = await TutorMedia.findOneAndUpdate({ tutorId }, { $pull: { qualificationDocs: { id: docId } } }, { new: true });
      await removeDoc(doc.file);
      return reply.send({ success: true, message: "Document removed.", data: fullView(media, apiBase(req)) });
    } catch (err) {
      req.log.error({ err }, "qualification doc delete failed");
      return fail(reply, 500, "Could not remove the document.");
    }
  });

  // ---- what others may see ----

  // Public: the demo video and the stated qualification of an approved tutor.
  app.get("/tutor-media/public/:tutorId", async (req, reply) => {
    try {
      const tutorId = String((req.params as any).tutorId || "");
      if (!Types.ObjectId.isValid(tutorId)) return fail(reply, 404, "Tutor not found.");
      const tutor = await User.findOne({ _id: tutorId, role: "tutor", status: "approved" }).select("_id").lean();
      if (!tutor) return fail(reply, 404, "Tutor not found.");
      const media = await TutorMedia.findOne({ tutorId });
      return reply.send({
        success: true,
        data: {
          demoVideo: videoOf(media, apiBase(req)),
          highestQualification: media?.highestQualification || "",
          hasQualificationDocs: (media?.qualificationDocs.length || 0) > 0,
        },
      });
    } catch (err) {
      req.log.error({ err }, "public tutor media failed");
      return fail(reply, 500, "Could not load this tutor's video.");
    }
  });

  app.get("/admin/tutors/:tutorId/media", adminOnly, async (req, reply) => {
    try {
      const tutorId = String((req.params as any).tutorId || "");
      if (!Types.ObjectId.isValid(tutorId)) return fail(reply, 404, "Tutor not found.");
      const media = await TutorMedia.findOne({ tutorId });
      return reply.send({ success: true, data: fullView(media, apiBase(req)) });
    } catch (err) {
      req.log.error({ err }, "admin tutor media failed");
      return fail(reply, 500, "Could not load this tutor's documents.");
    }
  });

  // The video itself. Players ask for it in ranges, so seeking works.
  app.get("/tutor-media/video/:name", async (req, reply) => {
    const found = await findVideo(String((req.params as any).name || ""));
    if (!found) return fail(reply, 404, "Video not found.");
    const range = parseRange(req.headers.range, found.size);
    reply
      .header("Content-Type", found.mime)
      .header("Accept-Ranges", "bytes")
      .header("X-Content-Type-Options", "nosniff")
      .header("Cache-Control", "public, max-age=86400");
    if (range === "invalid") {
      return reply.status(416).header("Content-Range", `bytes */${found.size}`).send();
    }
    if (range) {
      return reply
        .status(206)
        .header("Content-Range", `bytes ${range.start}-${range.end}/${found.size}`)
        .header("Content-Length", range.end - range.start + 1)
        .send(fs.createReadStream(found.path, { start: range.start, end: range.end }));
    }
    return reply.header("Content-Length", found.size).send(fs.createReadStream(found.path));
  });

  // A private document, through a link signed above for the tutor or an admin.
  app.get("/tutor-media/doc/:name", async (req, reply) => {
    const name = String((req.params as any).name || "");
    const query = (req.query || {}) as any;
    if (!docLinkIsValid(name, query.e, query.s)) return fail(reply, 403, "This link has expired. Open the document again from the app.");
    const found = await findDoc(name);
    if (!found) return fail(reply, 404, "Document not found.");
    return reply
      .header("Content-Type", found.mime)
      .header("Content-Length", found.size)
      .header("Content-Disposition", `inline; filename="qualification${name.slice(name.lastIndexOf("."))}"`)
      .header("X-Content-Type-Options", "nosniff")
      .header("Cache-Control", "private, no-store")
      .send(fs.createReadStream(found.path));
  });
}
