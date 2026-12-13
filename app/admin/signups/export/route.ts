import { adminForAction } from "@/lib/auth/guards";
import { listSignups, type SignupStatus } from "@/lib/stores/signup";
import { formatDateTime } from "@/lib/time";

const cell = (v: string) => {
  // Quote, and stop spreadsheet formula injection.
  const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return `"${safe.replace(/"/g, '""')}"`;
};

/** CSV of store sign-ups (Admin · Store sign-ups), with the same status filter. */
export async function GET(req: Request) {
  if (!(await adminForAction())) return Response.json({ code: "FORBIDDEN" }, { status: 403 });
  const raw = new URL(req.url).searchParams.get("status");
  const status = (["unverified", "verified", "live"] as const).find((s) => s === raw) as
    SignupStatus | undefined;
  const rows = await listSignups(status);
  const lines = [
    [
      "store_name",
      "whatsapp",
      "category",
      "logo",
      "status",
      "src",
      "created_beirut",
      "verified_beirut",
      "created_utc",
      "verified_utc",
    ],
    ...rows.map((r) => [
      r.name,
      r.phone ?? "",
      r.category,
      r.hasLogo ? "yes" : "no",
      r.status,
      r.src,
      formatDateTime(r.createdAt),
      r.verifiedAt ? formatDateTime(r.verifiedAt) : "",
      r.createdAt.toISOString(),
      r.verifiedAt?.toISOString() ?? "",
    ]),
  ];
  const day = new Date().toISOString().slice(0, 10);
  return new Response(lines.map((l) => l.map(cell).join(",")).join("\r\n") + "\r\n", {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="loop-store-signups-${status ?? "all"}-${day}.csv"`,
    },
  });
}
