import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { AppError } from "@/lib/errors";
import { MAX_UPLOAD_BYTES } from "@/lib/storage";

// Images an agent sends with a store: an https link (e.g. from the store's Instagram) or the file
// itself in base64. Same limits as /store/signup: JPG, PNG or WebP, at most 5 MB; saveImage then
// re-encodes it. Links are fetched only from public addresses, with at most 3 redirects.

export type ImageInput = { url?: string | null; data_base64?: string | null };

const TIMEOUT_MS = 10_000;

/** What the bytes are, from their first bytes; null when not JPG, PNG or WebP. */
export function sniffImage(b: Uint8Array): string | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  const ascii = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  return null;
}

/** Private, loopback, link-local and other non-public addresses. */
export function isPrivateAddress(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    );
  }
  const v = ip.toLowerCase();
  if (v.startsWith("::ffff:")) return isPrivateAddress(v.slice(7));
  return (
    v === "::" ||
    v === "::1" ||
    v.startsWith("fc") ||
    v.startsWith("fd") ||
    v.startsWith("fe8") ||
    v.startsWith("fe9") ||
    v.startsWith("fea") ||
    v.startsWith("feb")
  );
}

async function assertPublicUrl(raw: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new AppError("IMAGE_INVALID", "That image link isn't a valid URL.");
  }
  if (url.protocol !== "https:" || url.username || url.password)
    throw new AppError("IMAGE_INVALID", "Image links must start with https://.");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addresses = isIP(host)
    ? [host]
    : await lookup(host, { all: true })
        .then((r) => r.map((a) => a.address))
        .catch(() => []);
  if (!addresses.length || addresses.some(isPrivateAddress))
    throw new AppError("IMAGE_INVALID", "That image link can't be reached.");
  return url;
}

async function download(raw: string): Promise<Uint8Array> {
  let url = await assertPublicUrl(raw);
  for (let hop = 0; hop <= 3; hop++) {
    const res = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { Accept: "image/jpeg,image/png,image/webp" },
    }).catch(() => null);
    if (!res) throw new AppError("IMAGE_INVALID", "That image link didn't answer.");
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      url = await assertPublicUrl(new URL(res.headers.get("location")!, url).toString());
      continue;
    }
    if (!res.ok || !res.body)
      throw new AppError("IMAGE_INVALID", `That image link answered ${res.status}.`);
    if (Number(res.headers.get("content-length") ?? 0) > MAX_UPLOAD_BYTES)
      throw new AppError("PHOTO_TOO_LARGE");
    // Read at most 5 MB, whatever the server claims.
    const chunks: Uint8Array[] = [];
    let size = 0;
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_UPLOAD_BYTES) {
        await reader.cancel();
        throw new AppError("PHOTO_TOO_LARGE");
      }
      chunks.push(value);
    }
    const out = new Uint8Array(size);
    let at = 0;
    for (const c of chunks) {
      out.set(c, at);
      at += c.byteLength;
    }
    return out;
  }
  throw new AppError("IMAGE_INVALID", "That image link redirects too many times.");
}

/** Turn an agent's image into a File for saveImage, or throw IMAGE_INVALID / PHOTO_TOO_LARGE. */
export async function agentImage(input: ImageInput, name: string): Promise<File> {
  let bytes: Uint8Array;
  if (input.data_base64) {
    const clean = input.data_base64.replace(/^data:[^;]+;base64,/, "").replace(/\s/g, "");
    if (clean.length > Math.ceil((MAX_UPLOAD_BYTES * 4) / 3) + 4)
      throw new AppError("PHOTO_TOO_LARGE");
    bytes = new Uint8Array(Buffer.from(clean, "base64"));
  } else if (input.url) {
    bytes = await download(input.url);
  } else throw new AppError("IMAGE_INVALID", "Send the image as url or data_base64.");
  if (bytes.byteLength > MAX_UPLOAD_BYTES) throw new AppError("PHOTO_TOO_LARGE");
  const type = sniffImage(bytes);
  if (!type) throw new AppError("PHOTO_TYPE");
  return new File([bytes as BlobPart], name, { type });
}
