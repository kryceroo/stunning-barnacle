import { describe, expect, it } from "vitest";
import { HOST, hostEligibility, validateHostSchedule } from "./hosting";

const now = new Date("2026-12-10T03:00:00Z");
const ok = { birthYear: 1990, guardianStatus: "none" as const, banned: false, hasOpenFlag: false, resolvedCount: 30, meanBrier: 0.19, accountAgeDays: 30 };
describe("hostEligibility", () => {
  it("모두 충족하면 ok", () => expect(hostEligibility(ok, now).ok).toBe(true));
  it("경계값: 30건·0.2·30일", () => {
    expect(hostEligibility({ ...ok, resolvedCount: 29 }, now).ok).toBe(false);
    expect(hostEligibility({ ...ok, meanBrier: 0.2 }, now).ok).toBe(false);
    expect(hostEligibility({ ...ok, accountAgeDays: 29.9 }, now).ok).toBe(false);
  });
  it("미성년·출생연도 없음·보호자 동의 제한·차단·플래그", () => {
    expect(hostEligibility({ ...ok, birthYear: 2008 }, now).ok).toBe(false);
    expect(hostEligibility({ ...ok, birthYear: null }, now).ok).toBe(false);
    expect(hostEligibility({ ...ok, guardianStatus: "pending" }, now).ok).toBe(false);
    expect(hostEligibility({ ...ok, banned: true }, now).ok).toBe(false);
    expect(hostEligibility({ ...ok, hasOpenFlag: true }, now).ok).toBe(false);
    expect(hostEligibility({ ...ok, meanBrier: null }, now).ok).toBe(false);
  });
  it("실패 항목만 ok=false 로 표시", () => {
    const r = hostEligibility({ ...ok, resolvedCount: 5 }, now);
    expect(r.checks.filter((c) => !c.ok).map((c) => c.key)).toEqual(["resolved"]);
  });
});
describe("validateHostSchedule", () => {
  const d = (n: number) => new Date(now.getTime() + n * 86400e3);
  it("정상", () => expect(validateHostSchedule({ openAt: now, closeAt: d(10), resolveBy: d(12) }, now)).toBeNull());
  it("기간 짧음/김/판정일 역전/마감<공개", () => {
    expect(validateHostSchedule({ openAt: now, closeAt: d(1), resolveBy: d(5) }, now)).toMatch("최소");
    expect(validateHostSchedule({ openAt: now, closeAt: d(HOST.maxOpenDays + 1), resolveBy: d(400) }, now)).toMatch("최대");
    expect(validateHostSchedule({ openAt: now, closeAt: d(10), resolveBy: d(9) }, now)).toMatch("판정");
    expect(validateHostSchedule({ openAt: d(5), closeAt: d(4), resolveBy: d(9) }, now)).toMatch("이후");
  });
});
