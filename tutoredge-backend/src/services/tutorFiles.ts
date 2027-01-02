import crypto from "crypto";
import fs from "fs";
import path from "path";
import { looksLike } from "./classFiles";

/*
 * Tutor demo videos and qualification documents, kept on this server's own disk.
 *
 *   videos/  public: shown on the tutor's profile. Read by anyone who has the long random name.
 *   docs/    private: degree and marksheet scans. Read only through a link that this server
 *            signed for the tutor or an admin and that stops working after a few minutes.
 *   tmp/     a video that is still arriving. Phones send it in small pieces, because one request
 *            may not carry more than 10 MB.
 */

const ROOT = path.resolve(process.env.TUTOR_FILES_DIR || path.join(process.cwd(), "storage", "tutor-media"));
const VIDEOS = path.join(ROOT, "videos");
const DOCS = path.join(ROOT, "docs");
const TMP = path.join(ROOT, "tmp");

export const MAX_VIDEO_BYTES = 80 * 1024 * 1024;
export const VIDEO_CHUNK_BYTES = 4 * 1024 * 1024;
const STALE_UPLOAD_MS = 6 * 60 * 60 * 1000;

const VIDEO_TYPES: Record<string, string> = { ".mp4": "video/mp4", ".webm": "video/webm" };
const DOC_TYPES: Record<string, string> = {
  ".pdf": "application/pdf",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

const VIDEO_NAME = /^[a-f0-9]{48}\.(mp4|webm)$/;
const DOC_NAME = /^[a-f0-9]{48}\.(pdf|jpg|png|webp)$/;
const UPLOAD_ID = /^[a-f0-9]{32}$/;
const TUTOR_ID = /^[a-f0-9]{24}$/;

export function videoExtFor(mime: string): string | null {
  const m = mime.toLowerCase();
  if (m === "video/mp4" || m === "video/quicktime" || m === "video/3gpp") return ".mp4"; // all are the same "ftyp" family
  if (m === "video/webm") return ".webm";
  return null;
}

export function docExtFor(mime: string): string | null {
  const found = Object.entries(DOC_TYPES).find(([, type]) => type === mime.toLowerCase());
  return found ? found[0] : null;
}

/** True when the first bytes really are a video of the kind its extension says. */
export function looksLikeVideo(head: Buffer, ext: string): boolean {
  if (ext === ".mp4") return head.length >= 12 && head.subarray(4, 8).toString("latin1") === "ftyp";
  if (ext === ".webm") return head.length >= 4 && head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3;
  return false;
}

function partPath(tutorId: string, uploadId: string, ext: string) {
  return path.join(TMP, `${tutorId}.${uploadId}${ext}.part`);
}

async function removeQuietly(file: string) {
  await fs.promises.unlink(file).catch(() => undefined);
}

/** Starts a new video upload for this tutor. Any unfinished earlier one of theirs is dropped. */
export async function startVideoUpload(tutorId: string, ext: string): Promise<string> {
  if (!TUTOR_ID.test(tutorId) || !VIDEO_TYPES[ext]) throw new Error("bad upload");
  await fs.promises.mkdir(TMP, { recursive: true });
  const now = Date.now();
  for (const name of await fs.promises.readdir(TMP)) {
    const full = path.join(TMP, name);
    if (name.startsWith(`${tutorId}.`)) {
      await removeQuietly(full);
    } else {
      const stat = await fs.promises.stat(full).catch(() => null);
      if (stat && now - stat.mtimeMs > STALE_UPLOAD_MS) await removeQuietly(full);
    }
  }
  const uploadId = crypto.randomBytes(16).toString("hex");
  await fs.promises.writeFile(partPath(tutorId, uploadId, ext), Buffer.alloc(0), { flag: "wx", mode: 0o640 });
  return uploadId;
}

async function findPart(tutorId: string, uploadId: string): Promise<{ file: string; ext: string; size: number } | null> {
  if (!TUTOR_ID.test(tutorId) || !UPLOAD_ID.test(uploadId)) return null;
  for (const ext of Object.keys(VIDEO_TYPES)) {
    const file = partPath(tutorId, uploadId, ext);
    const stat = await fs.promises.stat(file).catch(() => null);
    if (stat?.isFile()) return { file, ext, size: stat.size };
  }
  return null;
}

export type ChunkResult = { ok: true; received: number } | { ok: false; reason: "missing" | "offset" | "too_big" | "not_video"; received?: number };

/** Adds the next piece. [offset] must be exactly how much has arrived so far, so a repeat cannot corrupt the file. */
export async function appendVideoChunk(tutorId: string, uploadId: string, offset: number, chunk: Buffer): Promise<ChunkResult> {
  const part = await findPart(tutorId, uploadId);
  if (!part) return { ok: false, reason: "missing" };
  if (offset !== part.size) return { ok: false, reason: "offset", received: part.size };
  if (part.size + chunk.length > MAX_VIDEO_BYTES) {
    await removeQuietly(part.file);
    return { ok: false, reason: "too_big" };
  }
  if (part.size === 0 && !looksLikeVideo(chunk.subarray(0, 12), part.ext)) {
    await removeQuietly(part.file);
    return { ok: false, reason: "not_video" };
  }
  await fs.promises.appendFile(part.file, chunk);
  return { ok: true, received: part.size + chunk.length };
}

/** Moves a fully arrived video into place. Returns its stored name, or null when it is not complete. */
export async function finishVideoUpload(tutorId: string, uploadId: string, expectedSize: number): Promise<{ name: string; mime: string; size: number } | null> {
  const part = await findPart(tutorId, uploadId);
  if (!part || part.size === 0 || part.size !== expectedSize) return null;
  await fs.promises.mkdir(VIDEOS, { recursive: true });
  const name = `${crypto.randomBytes(24).toString("hex")}${part.ext}`;
  await fs.promises.rename(part.file, path.join(VIDEOS, name));
  return { name, mime: VIDEO_TYPES[part.ext], size: part.size };
}

export async function findVideo(name: string): Promise<{ path: string; mime: string; size: number } | null> {
  if (!VIDEO_NAME.test(name)) return null;
  const full = path.join(VIDEOS, name);
  const stat = await fs.promises.stat(full).catch(() => null);
  return stat?.isFile() ? { path: full, mime: VIDEO_TYPES[path.extname(name)], size: stat.size } : null;
}

export async function removeVideo(name: string) {
  if (VIDEO_NAME.test(name)) await removeQuietly(path.join(VIDEOS, name));
}

/** Stores a qualification document. Returns its stored name, or null when the bytes are not what the type says. */
export async function storeDoc(buffer: Buffer, ext: string): Promise<string | null> {
  if (!DOC_TYPES[ext] || !looksLike(buffer, ext)) return null;
  await fs.promises.mkdir(DOCS, { recursive: true });
  const name = `${crypto.randomBytes(24).toString("hex")}${ext}`;
  await fs.promises.writeFile(path.join(DOCS, name), buffer, { flag: "wx", mode: 0o640 });
  return name;
}

export async function findDoc(name: string): Promise<{ path: string; mime: string; size: number } | null> {
  if (!DOC_NAME.test(name)) return null;
  const full = path.join(DOCS, name);
  const stat = await fs.promises.stat(full).catch(() => null);
  return stat?.isFile() ? { path: full, mime: DOC_TYPES[path.extname(name)], size: stat.size } : null;
}

export async function removeDoc(name: string) {
  if (DOC_NAME.test(name)) await removeQuietly(path.join(DOCS, name));
}

// ---- short-lived links to private documents ----

// Without a configured secret the key lives only as long as this process: links simply stop
// working after a restart, which is safe.
const LINK_KEY = process.env.JWT_SECRET ? `tutor-doc-link:${process.env.JWT_SECRET}` : crypto.randomBytes(32).toString("hex");
const LINK_MINUTES = 15;

function linkSignature(name: string, expires: number): string {
  return crypto.createHmac("sha256", LINK_KEY).update(`${name}|${expires}`).digest("hex");
}

/** Query string that lets whoever holds it read [name] for the next few minutes. */
export function signDocLink(name: string, now = Date.now()): string {
  const expires = Math.floor(now / 1000) + LINK_MINUTES * 60;
  return `e=${expires}&s=${linkSignature(name, expires)}`;
}

export function docLinkIsValid(name: string, expires: unknown, signature: unknown, now = Date.now()): boolean {
  const e = Number(expires);
  if (!DOC_NAME.test(name) || !Number.isInteger(e) || typeof signature !== "string" || !/^[a-f0-9]{64}$/.test(signature)) return false;
  if (e * 1000 < now) return false;
  return crypto.timingSafeEqual(Buffer.from(signature, "hex"), Buffer.from(linkSignature(name, e), "hex"));
}

/** Parses a "Range: bytes=a-b" header for a file of [size] bytes. Null = send the whole file. */
export function parseRange(header: unknown, size: number): { start: number; end: number } | null | "invalid" {
  if (typeof header !== "string" || !header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match || (match[1] === "" && match[2] === "")) return "invalid";
  let start: number;
  let end: number;
  if (match[1] === "") {
    const last = Number(match[2]);
    if (last <= 0) return "invalid";
    start = Math.max(0, size - last);
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] === "" ? size - 1 : Math.min(Number(match[2]), size - 1);
  }
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= size) return "invalid";
  return { start, end };
}
