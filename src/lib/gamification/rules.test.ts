import { describe, expect, it } from "vitest";
import { addWeeks, contrarianBadges, isContrarianHit, leagueMovements, levelFromXp, nextStreak, resolvedBadges, settleXp, skillScore, streakBadges, weekRange, weekStartKst, xpForLevel } from "./rules";

describe("skill/xp", () => {
  it("skillScore 경계", () => { expect(skillScore(0)).toBe(1); expect(skillScore(0.25)).toBe(0); expect(skillScore(0.9)).toBe(0); expect(skillScore(0.125)).toBeCloseTo(0.5); });
  it("settleXp", () => { expect(settleXp(0)).toBe(40); expect(settleXp(0.125)).toBe(20); expect(settleXp(0.5)).toBe(0); });
  it("레벨", () => { expect(levelFromXp(0)).toBe(1); expect(levelFromXp(40)).toBe(2); expect(levelFromXp(160)).toBe(3); expect(xpForLevel(3)).toBe(160); expect(levelFromXp(xpForLevel(5))).toBe(5); });
});
describe("contrarian", () => {
  it("YES 결과: 군중 ≤0.2, 나 ≥0.6", () => { expect(isContrarianHit(0.7, 0.15, 1)).toBe(true); expect(isContrarianHit(0.5, 0.15, 1)).toBe(false); expect(isContrarianHit(0.7, 0.3, 1)).toBe(false); });
  it("NO 결과: 군중 ≥0.8, 나 ≤0.4", () => { expect(isContrarianHit(0.3, 0.85, 0)).toBe(true); expect(isContrarianHit(0.5, 0.85, 0)).toBe(false); });
});
describe("week (KST 월요일)", () => {
  it("일요일 KST 23:59 는 직전 월요일", () => { expect(weekStartKst(new Date("2026-12-13T14:59:00Z"))).toBe("2026-12-07"); });
  it("월요일 KST 00:00 정각은 새 주", () => { expect(weekStartKst(new Date("2026-12-13T15:00:00Z"))).toBe("2026-12-14"); });
  it("range/addWeeks", () => {
    const r = weekRange("2026-12-07"); expect(r.from.toISOString()).toBe("2026-12-06T15:00:00.000Z"); expect(r.to.getTime() - r.from.getTime()).toBe(7 * 86400e3);
    expect(addWeeks("2026-12-28", 1)).toBe("2027-01-04"); expect(addWeeks("2026-12-07", -1)).toBe("2026-11-30");
  });
});
describe("leagueMovements", () => {
  const xp = (n: number) => Array.from({ length: n }, (_, i) => 100 - i);
  it("30명: 상위5 승급 하위5 강등", () => { const m = leagueMovements(xp(30), 2); expect(m.filter((x) => x === "promoted")).toHaveLength(5); expect(m.filter((x) => x === "demoted")).toHaveLength(5); expect(m[0]).toBe("promoted"); expect(m[29]).toBe("demoted"); });
  it("브론즈는 강등 없음, 마스터는 승급 없음", () => { expect(leagueMovements(xp(30), 0)).not.toContain("demoted"); expect(leagueMovements(xp(30), 5)).not.toContain("promoted"); });
  it("10명 미만은 이동 없음", () => { expect(new Set(leagueMovements(xp(9), 2))).toEqual(new Set(["stayed"])); });
  it("주간 XP 10 미만은 승급 불가", () => { const m = leagueMovements([9, 8, 7, 6, 5, 4, 3, 2, 1, 0], 1); expect(m).not.toContain("promoted"); });
});
describe("streak", () => {
  it("3건 이상이면 +1, 4주째 동결권 +1 (최대 2)", () => {
    expect(nextStreak({ streakWeeks: 3, streakFreezes: 0 }, 3)).toEqual({ streakWeeks: 4, streakFreezes: 1, usedFreeze: false });
    expect(nextStreak({ streakWeeks: 7, streakFreezes: 2 }, 5).streakFreezes).toBe(2);
  });
  it("미달 시 동결권 소모, 없으면 리셋", () => {
    expect(nextStreak({ streakWeeks: 5, streakFreezes: 1 }, 2)).toEqual({ streakWeeks: 5, streakFreezes: 0, usedFreeze: true });
    expect(nextStreak({ streakWeeks: 5, streakFreezes: 0 }, 2).streakWeeks).toBe(0);
    expect(nextStreak({ streakWeeks: 0, streakFreezes: 1 }, 0)).toEqual({ streakWeeks: 0, streakFreezes: 1, usedFreeze: false });
  });
});
describe("badges", () => {
  it("조건", () => {
    expect(resolvedBadges(20, 0.1)).toEqual(["resolved_10", "sharpshooter"]); expect(resolvedBadges(20, 0.2)).toEqual(["resolved_10"]);
    expect(contrarianBadges(5)).toEqual(["contrarian_1", "contrarian_5"]); expect(streakBadges(12)).toEqual(["streak_4", "streak_12"]);
  });
});
