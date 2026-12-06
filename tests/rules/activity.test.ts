import { describe, expect, it, vi } from "vitest";
import { auditPage, systemHealth, AUDIT_PAGE_SIZE } from "@/lib/admin/activity";
import { db } from "@/lib/db";
import { JOBS, runJob } from "@/lib/jobs";
import { recordError } from "@/lib/monitoring";

const req = { path: "/s/bean-corner?phone=96176157762", method: "POST" };

describe("error monitoring (milestone 10)", () => {
  it("records server errors without the query string, and skips Next.js control flow", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await recordError(new Error("boom"), req, { routeType: "action" })).toBe(true);
    const redirect = Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;push;/x" });
    expect(await recordError(redirect, req)).toBe(false);
    const rows = await db.errorLog.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ message: "boom", path: "/s/bean-corner", routeType: "action" });
  });

  it("keeps at most 60 errors a minute", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const now = new Date();
    await db.errorLog.createMany({
      data: Array.from({ length: 60 }, () => ({ message: "x", path: "/", method: "GET" })),
    });
    expect(await recordError(new Error("one more"), req, undefined, now)).toBe(false);
    expect(await db.errorLog.count()).toBe(60);
  });

  it("logs failed job runs and reports the job as failing until it succeeds", async () => {
    const spy = vi.spyOn(JOBS, "cleanup").mockRejectedValueOnce(new Error("db down"));
    await expect(runJob("cleanup")).rejects.toThrow("db down");
    let health = await systemHealth();
    let cleanup = health.jobs.find((j) => j.name === "cleanup")!;
    expect(cleanup).toMatchObject({ state: "failing", lastError: "db down" });
    spy.mockRestore();

    await runJob("cleanup", new Date(Date.now() + 1000));
    health = await systemHealth(new Date(Date.now() + 2000));
    cleanup = health.jobs.find((j) => j.name === "cleanup")!;
    expect(cleanup.state).toBe("ok");
    expect(health.jobs.find((j) => j.name === "partner-earnings")!.state).toBe("never");
  });

  it("flags an hourly job that hasn't run for over 2 hours as late", async () => {
    const threeHoursAgo = new Date(Date.now() - 3 * 3_600_000);
    await db.auditLog.create({
      data: {
        action: "job.finalise-charges",
        target: "job:finalise-charges",
        createdAt: threeHoursAgo,
      },
    });
    const health = await systemHealth();
    expect(health.jobs.find((j) => j.name === "finalise-charges")!.state).toBe("late");
  });
});

describe("audit log review", () => {
  it("filters by area and target, names the actor and pages back", async () => {
    const admin = await db.user.create({
      data: { phone: "+99970000001", name: "Raoul", roles: ["ADMIN"] },
    });
    const base = Date.now() - 1_000_000;
    await db.auditLog.createMany({
      data: Array.from({ length: AUDIT_PAGE_SIZE + 5 }, (_, i) => ({
        actorId: admin.id,
        action: "store.update",
        target: `store:s${i}`,
        createdAt: new Date(base + i * 1000),
      })),
    });
    await db.auditLog.create({ data: { action: "topup.confirm", target: "topup:t1" } });

    const first = await auditPage({ area: "store" });
    expect(first.rows).toHaveLength(AUDIT_PAGE_SIZE);
    expect(first.rows[0]).toMatchObject({ target: `store:s${AUDIT_PAGE_SIZE + 4}` });
    expect(first.rows[0].actor?.name).toBe("Raoul");
    expect(first.nextBefore).not.toBeNull();
    const second = await auditPage({ area: "store", before: first.nextBefore! });
    expect(second.rows).toHaveLength(5);
    expect(second.nextBefore).toBeNull();

    const topups = await auditPage({ area: "topup" });
    expect(topups.rows.map((r) => r.target)).toEqual(["topup:t1"]);
    expect(topups.rows[0].actor).toBeNull();
    expect((await auditPage({ q: "store:s3" })).rows.length).toBeGreaterThan(0);
  });
});
