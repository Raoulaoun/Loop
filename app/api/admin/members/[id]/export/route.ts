import { adminForAction } from "@/lib/auth/guards";
import { isAppError } from "@/lib/errors";
import { exportMember } from "@/lib/members/privacy";

/** GET /api/admin/members/:id/export — the member's data as a JSON download. Admin only, logged. */
export async function GET(
  _req: Request,
  { params }: RouteContext<"/api/admin/members/[id]/export">,
) {
  const admin = await adminForAction();
  if (!admin) return Response.json({ code: "FORBIDDEN" }, { status: 403 });
  const { id } = await params;
  try {
    const data = await exportMember(id, admin.id);
    return new Response(JSON.stringify(data, null, 2), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="loop-member-${data.profile.memberNo.replace(/\s/g, "")}.json"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    if (isAppError(e)) return Response.json({ code: e.code, message: e.message }, { status: 404 });
    throw e;
  }
}
