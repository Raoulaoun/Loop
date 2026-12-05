import { readLocal } from "@/lib/storage";

// Serves photos stored on local disk (when no S3/R2 bucket is configured).
// Files are re-encoded WebP with random names, so they can be cached forever.
export async function GET(_req: Request, { params }: RouteContext<"/api/media/[...key]">) {
  const { key } = await params;
  const path = key.join("/");
  if (!/^[\w/-]+\.webp$/.test(path)) return new Response("Not found", { status: 404 });
  const body = await readLocal(path);
  if (!body) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(body), {
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
