import crypto from "crypto";
import fs from "fs";
import path from "path";

/*
 * Files shared in a live class (PDFs, pictures, the saved "Class notes" PDF) are kept on this
 * server's own disk, not with an outside file host, so a student can always open and download them.
 *
 * Each file gets a long random name. Anyone who has the address can read the file (that is what
 * lets a phone's browser or PDF viewer open it), so the name is the key: 24 random bytes, never
 * derived from the class or the person. Names are checked strictly before any disk access.
 */

const DIR = path.resolve(process.env.CLASS_FILES_DIR || path.join(process.cwd(), "storage", "class-files"));

const TYPES: Record<string, string> = {
  ".pdf": "application/pdf",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

const NAME = /^[a-f0-9]{48}\.(pdf|jpg|png|webp)$/;

/** True when [buffer] really is what its extension says; a renamed file of another kind is refused. */
export function looksLike(buffer: Buffer, ext: string): boolean {
  const head = buffer.subarray(0, 12);
  switch (ext) {
    case ".pdf":
      return head.subarray(0, 5).toString("latin1") === "%PDF-";
    case ".jpg":
      return head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
    case ".png":
      return head.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    case ".webp":
      return head.subarray(0, 4).toString("latin1") === "RIFF" && head.subarray(8, 12).toString("latin1") === "WEBP";
    default:
      return false;
  }
}

/** Writes the file and returns the name it is stored under. */
export async function storeClassFile(buffer: Buffer, ext: string): Promise<string> {
  if (!TYPES[ext]) throw new Error("unsupported class file type");
  await fs.promises.mkdir(DIR, { recursive: true });
  const name = `${crypto.randomBytes(24).toString("hex")}${ext}`;
  // "wx": never overwrite, even in the impossible case of a repeated name.
  await fs.promises.writeFile(path.join(DIR, name), buffer, { flag: "wx", mode: 0o640 });
  return name;
}

/** The stored file for [name], or null when the name is not one this server gave out or the file is gone. */
export async function findClassFile(name: string): Promise<{ path: string; mime: string; size: number } | null> {
  if (!NAME.test(name)) return null;
  const full = path.join(DIR, name);
  try {
    const stat = await fs.promises.stat(full);
    if (!stat.isFile()) return null;
    return { path: full, mime: TYPES[path.extname(name)], size: stat.size };
  } catch {
    return null;
  }
}
