import { headers } from "next/headers";

/** The visitor's device id (loop_device cookie, or the one proxy.ts just made) and user agent. */
export async function visitor() {
  const h = await headers();
  const cookie = /(?:^|;\s*)loop_device=([^;]+)/.exec(h.get("cookie") ?? "")?.[1];
  return { visitorId: cookie ?? h.get("x-loop-device"), userAgent: h.get("user-agent") };
}
