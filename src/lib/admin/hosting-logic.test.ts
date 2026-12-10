import { describe, expect, it } from "vitest";
import { checkGrantable, countReasons, isReportAction, planApproval, validateNote } from "./hosting-logic";

const now = new Date("2026-12-10T00:00:00Z");
const day = 86400e3;

describe("hosting-logic", () => {
  it("validateNote", () => {
    expect(validateNote("abcd")).toMatch(/5자/);
    expect(validateNote("  abcde ")).toBeNull();
    expect(validateNote(null)).not.toBeNull();
  });
  it("checkGrantable", () => {
    const ok = { birthYear: 1990, banned: false, guardianStatus: "none" as const };
    expect(checkGrantable(ok, now).ok).toBe(true);
    expect(checkGrantable({ ...ok, banned: true }, now).ok).toBe(false);
    expect(checkGrantable({ ...ok, guardianStatus: "pending" }, now).ok).toBe(false);
    expect(checkGrantable({ ...ok, guardianStatus: "approved" }, now).ok).toBe(true);
    expect(checkGrantable({ ...ok, birthYear: null }, now).ok).toBe(false);
    expect(checkGrantable({ ...ok, birthYear: 2010 }, now).ok).toBe(false);
    expect(checkGrantable({ ...ok, birthYear: 2007 }, now).ok).toBe(false); // 보수적 나이 18
  });
  it("planApproval: 과거 openAt 은 now, 미래는 유지, 짧은 기간은 거부", () => {
    const q = { openAt: new Date(now.getTime() - day), closeAt: new Date(now.getTime() + 10 * day), resolveBy: new Date(now.getTime() + 12 * day) };
    const a = planApproval(q, null, now);
    expect(a.ok && a.openAt.getTime()).toBe(now.getTime());
    const fut = new Date(now.getTime() + 2 * day);
    const b = planApproval(q, fut, now);
    expect(b.ok && b.openAt.getTime()).toBe(fut.getTime());
    const c = planApproval({ ...q, closeAt: new Date(now.getTime() + 1 * day) }, null, now);
    expect(c.ok).toBe(false);
    expect(planApproval(q, new Date(NaN), now).ok).toBe(false);
  });
  it("countReasons", () => {
    expect(countReasons(["illegal", "other", "illegal"])).toEqual([
      { reason: "illegal", label: "불법 정보", count: 2 }, { reason: "other", label: "기타", count: 1 },
    ]);
  });
  it("isReportAction", () => {
    expect(isReportAction("hide")).toBe(true);
    expect(isReportAction("delete")).toBe(false);
  });
});
