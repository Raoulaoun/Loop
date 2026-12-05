import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { AppError } from "@/lib/errors";

// Store photos. With STORAGE_BUCKET/KEY/SECRET/PUBLIC_URL set, images go to an
// S3-compatible bucket (Cloudflare R2: also set STORAGE_ENDPOINT). Otherwise they
// are written under STORAGE_DIR (default ./.uploads) and served by /api/media —
// on Railway, mount a volume there so they survive deploys.

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const ALLOWED = ["image/jpeg", "image/png", "image/webp"];

function s3() {
  const { STORAGE_BUCKET, STORAGE_KEY, STORAGE_SECRET, STORAGE_PUBLIC_URL } = process.env;
  if (!STORAGE_BUCKET || !STORAGE_KEY || !STORAGE_SECRET || !STORAGE_PUBLIC_URL) return null;
  return {
    bucket: STORAGE_BUCKET,
    publicUrl: STORAGE_PUBLIC_URL.replace(/\/$/, ""),
    client: new S3Client({
      region: process.env.STORAGE_REGION ?? "auto",
      endpoint: process.env.STORAGE_ENDPOINT || undefined,
      credentials: { accessKeyId: STORAGE_KEY, secretAccessKey: STORAGE_SECRET },
    }),
  };
}

export const localDir = () => path.resolve(process.env.STORAGE_DIR ?? ".uploads");

/**
 * Check, re-encode (strips metadata, resizes to at most 2000px) and store an image.
 * Returns its public URL.
 */
export async function saveImage(file: File, folder: string, maxSide = 2000): Promise<string> {
  if (!ALLOWED.includes(file.type)) throw new AppError("PHOTO_TYPE");
  if (file.size > MAX_UPLOAD_BYTES) throw new AppError("PHOTO_TOO_LARGE");
  const sharp = (await import("sharp")).default;
  let body: Buffer;
  try {
    body = await sharp(Buffer.from(await file.arrayBuffer()))
      .rotate()
      .resize({ width: maxSide, height: maxSide, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer();
  } catch {
    throw new AppError("PHOTO_TYPE");
  }
  const key = `${folder}/${randomUUID()}.webp`;
  const remote = s3();
  if (remote) {
    await remote.client.send(
      new PutObjectCommand({
        Bucket: remote.bucket,
        Key: key,
        Body: body,
        ContentType: "image/webp",
        CacheControl: "public, max-age=31536000, immutable",
      }),
    );
    return `${remote.publicUrl}/${key}`;
  }
  const full = path.join(localDir(), key);
  await mkdir(path.dirname(full), { recursive: true });
  await writeFile(full, body);
  return `/api/media/${key}`;
}

/** Read a locally stored file (for /api/media). Returns null for anything outside the folder. */
export async function readLocal(key: string): Promise<Buffer | null> {
  const root = localDir();
  const full = path.resolve(root, key);
  if (!full.startsWith(root + path.sep)) return null;
  return readFile(full).catch(() => null);
}
