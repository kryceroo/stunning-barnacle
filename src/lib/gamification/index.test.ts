import { afterAll, describe, expect, it, vi } from "vitest";
import { eq, inArray } from "drizzle-orm";

vi.mock("@/lib/compliance", () => ({ checkUserText: () => ({ ok: true, issues: [] }) }));

const fx = await import("@/lib/scoring/test-fixtures");
const g = await import("./index");
const svc = await import("@/lib/forecasts/service");
const scoring = await import("@/lib/scoring");
const rules = await import("./rules");
const { db, schema, HOUR, DAY, makeUser, makeQuestion, addForecast } = fx;

const cohortIds: string[] = [];
const flagIds: string[] = [];
afterAll(async () => {
  if (flagIds.length) await db.delete(schema.abuseFlags).where(inArray(schema.abuseFlags.id, flagIds));
  await fx.cleanup();
  if (cohortIds.length) await db.delete(schema.leagueCohorts).where(inArray(schema.leagueCohorts.id, cohortIds));
});

const events = (userId: string) => db.select().from(schema.xpEvents).where(eq(schema.xpEvents.userId, userId));
const prog = async (userId: string) => (await db.select().from(schema.userProgress).where(eq(schema.userProgress.userId, userId)))[0];
async function cohort(weekStart: string, tier: number) {
  const [c] = await db.insert(schema.leagueCohorts).values({ weekStart, tier }).returning();
  cohortIds.push(c.id);
  return c;
}

describe("XP 적립", () => {
  it("awardXp 멱등, totalXp 동기화, 차단 사용자 제외", async () => {
    const u = await makeUser();
    expect(await g.awardXp(u.id, "settle", "r1", 7)).toBe(true);
    expect(await g.awardXp(u.id, "settle", "r1", 7)).toBe(false);
    expect((await prog(u.id)).totalXp).toBe(7);
    const b = await makeUser({ banned: true });
    expect(await g.awardXp(b.id, "settle", "r1", 7)).toBe(false);
    expect(await events(b.id)).toHaveLength(0);
  });

  it("submitForecast: 질문당 첫 예측 +2, 재예측은 0, 근거 20자 이상 +1(질문당 1회)", async () => {
    const u = await makeUser();
    const q = await makeQuestion();
    const long = "가".repeat(20);
    await svc.submitForecast({ userId: u.id, questionId: q.id, probability: 30, rationale: "짧음" });
    await svc.submitForecast({ userId: u.id, questionId: q.id, probability: 40, rationale: long });
    await svc.submitForecast({ userId: u.id, questionId: q.id, probability: 50, rationale: long });
    const ev = await events(u.id);
    expect(ev.filter((e) => e.kind === "forecast").map((e) => e.xp)).toEqual([2]);
    expect(ev.filter((e) => e.kind === "rationale").map((e) => e.xp)).toEqual([1]);
    expect((await prog(u.id)).totalXp).toBe(3);
    const view = await g.getLeagueView(u.id);
    expect(view.cohortId).not.toBeNull();
    if (view.cohortId) cohortIds.push(view.cohortId);
  });

  it("주간 상한: forecast 60, rationale 15", async () => {
    const u = await makeUser();
    const qs = [];
    for (let i = 0; i < 32; i++) qs.push(await makeQuestion());
    for (const q of qs) {
      await g.awardForecastXp({
        userId: u.id, questionId: q.id, forecastId: "f", rationale: "나".repeat(25), isFirstOnQuestion: true,
      });
    }
    const ev = await events(u.id);
    expect(ev.filter((e) => e.kind === "forecast").reduce((a, e) => a + e.xp, 0)).toBe(rules.XP.forecastWeeklyCap);
    expect(ev.filter((e) => e.kind === "rationale").reduce((a, e) => a + e.xp, 0)).toBe(rules.XP.rationaleWeeklyCap);
    const m = await db.select().from(schema.leagueMembers).where(eq(schema.leagueMembers.userId, u.id));
    m.forEach((r) => cohortIds.push(r.cohortId));
  });
});

describe("settleQuestionXp", () => {
  it("settle + 역발상 보너스, 재채점 시 삭제 후 재삽입, 무효 시 삭제", async () => {
    const q = await makeQuestion({ closeAt: new Date(Date.now() + HOUR) });
    const hit = await makeUser();
    const crowd = await Promise.all(Array.from({ length: 4 }, () => makeUser()));
    const t = new Date(Date.now() - 5 * HOUR);
    await addForecast(q.id, hit.id, 90, t);
    for (const c of crowd) await addForecast(q.id, c.id, 5, t);
    // crowd mean = (0.9 + 4*0.05)/5 = 0.22 → 역발상 조건(<=0.2) 미충족. 군중을 더 낮춘다
    const extra = await Promise.all(Array.from({ length: 4 }, () => makeUser()));
    for (const c of extra) await addForecast(q.id, c.id, 5, t);
    await db.update(schema.questions).set({ status: "resolved", outcome: true, closeAt: new Date(Date.now() - HOUR), resolvedAt: new Date() }).where(eq(schema.questions.id, q.id));
    await scoring.scoreResolvedQuestion(q.id);

    const ev = await events(hit.id);
    const settle = ev.find((e) => e.kind === "settle");
    expect(settle?.xp).toBeGreaterThan(30);
    expect(ev.find((e) => e.kind === "contrarian")?.xp).toBe(rules.XP.contrarianBonus);
    expect((await events(crowd[0].id)).find((e) => e.kind === "settle")?.xp ?? 0).toBeLessThan(5);
    const total = (await prog(hit.id)).totalXp;
    expect(total).toBe(ev.reduce((a, e) => a + e.xp, 0));
    const badges = await db.select().from(schema.userBadges).where(eq(schema.userBadges.userId, hit.id));
    expect(badges.map((b) => b.badgeKey)).toEqual(expect.arrayContaining(["first_forecast", "contrarian_1"]));

    // 재채점: 중복 없음
    await scoring.scoreResolvedQuestion(q.id);
    expect((await events(hit.id)).filter((e) => e.kind === "settle")).toHaveLength(1);

    // 무효화: 삭제
    await db.update(schema.questions).set({ status: "annulled" }).where(eq(schema.questions.id, q.id));
    await scoring.scoreResolvedQuestion(q.id);
    expect((await events(hit.id)).filter((e) => e.kind === "settle" || e.kind === "contrarian")).toHaveLength(0);
    expect((await prog(hit.id)).totalXp).toBe(0);
  });

  it("확정되지 않은 질문은 정산 없이 scoreResolvedQuestion 성공", async () => {
    const q = await makeQuestion();
    await expect(scoring.scoreResolvedQuestion(q.id)).resolves.toBeUndefined();
  });
});

describe("getProgress / 배지", () => {
  it("행이 없으면 기본값, 레벨 계산", async () => {
    const u = await makeUser();
    expect(await g.getProgress(u.id)).toMatchObject({ totalXp: 0, level: 1, xpToNext: 40, leagueName: "브론즈" });
    await g.awardXp(u.id, "settle", "x", 45);
    expect(await g.getProgress(u.id)).toMatchObject({ totalXp: 45, level: 2 });
  });
});

describe("리그 코호트", () => {
  it("30명씩 채우고 다음 코호트 생성, 중복 배정 없음, banned/flagged 제외", async () => {
    const now = new Date("2031-03-05T03:00:00Z");
    const week = rules.weekStartKst(now);
    const users = await Promise.all(Array.from({ length: 31 }, () => makeUser()));
    for (const u of users) await g.ensureLeagueMembership(u.id, now);
    await g.ensureLeagueMembership(users[0].id, now);
    const rows = await db.select().from(schema.leagueMembers).where(inArray(schema.leagueMembers.userId, users.map((u) => u.id)));
    expect(rows).toHaveLength(31);
    const by = new Map<string, number>();
    rows.forEach((r) => by.set(r.cohortId, (by.get(r.cohortId) ?? 0) + 1));
    by.forEach((_, k) => cohortIds.push(k));
    expect([...by.values()].sort()).toEqual([1, 30]);
    const cs = await db.select().from(schema.leagueCohorts).where(inArray(schema.leagueCohorts.id, [...by.keys()]));
    cs.forEach((c) => expect(c).toMatchObject({ weekStart: week, tier: 0, status: "open" }));

    const banned = await makeUser({ banned: true });
    const flagged = await makeUser();
    const [f] = await db.insert(schema.abuseFlags).values({ userId: flagged.id, reason: "test" }).returning();
    flagIds.push(f.id);
    await g.ensureLeagueMembership(banned.id, now);
    await g.ensureLeagueMembership(flagged.id, now);
    const ex = await db.select().from(schema.leagueMembers).where(inArray(schema.leagueMembers.userId, [banned.id, flagged.id]));
    expect(ex).toHaveLength(0);
  });
});

describe("ensureLeagueMembershipForActiveUsers", () => {
  it("최근 예측이 있는 사용자만 이번 주 코호트에 배정 (Date 파라미터 회귀)", async () => {
    const now = new Date();
    const active = await makeUser();
    const idle = await makeUser();
    const q = await makeQuestion({});
    await addForecast(q.id, active.id, 60, new Date(now.getTime() - HOUR));
    await g.ensureLeagueMembershipForActiveUsers(now);
    const rows = await db.select().from(schema.leagueMembers).where(inArray(schema.leagueMembers.userId, [active.id, idle.id]));
    rows.forEach((r) => cohortIds.push(r.cohortId));
    expect(rows.map((r) => r.userId)).toEqual([active.id]);
  });
});

describe("runWeeklyLeagueClose", () => {
  it("순위·이동·스트릭·티어 배지·멱등", async () => {
    const week = "2020-06-01"; // 월요일
    const { from } = rules.weekRange(week);
    const c = await cohort(week, 1);
    const users = [];
    for (let i = 0; i < 12; i++) users.push(await makeUser());
    // 가입 순서 = users 순서. 앞 두 명은 동점(20xp) → 먼저 가입한 쪽이 앞
    const xps = [20, 20, 50, 40, 30, 25, 15, 12, 11, 10, 9, 0];
    for (let i = 0; i < users.length; i++) {
      await db.insert(schema.leagueMembers).values({ cohortId: c.id, userId: users[i].id, weekStart: week });
      if (xps[i] > 0) await g.awardXp(users[i].id, "settle", `w-${i}`, xps[i], new Date(from.getTime() + DAY));
    }
    // users[2] 는 그 주에 서로 다른 질문 3개 예측 → 스트릭 +1
    for (let i = 0; i < 3; i++) {
      const q = await makeQuestion();
      await addForecast(q.id, users[2].id, 60, new Date(from.getTime() + DAY + i * HOUR));
    }
    const now = new Date("2020-06-10T01:00:00Z");
    const r = await g.runWeeklyLeagueClose(now);
    expect(r).toEqual({ closedCohorts: 1, promoted: 5, demoted: 5 });
    const r2 = await g.runWeeklyLeagueClose(now);
    expect(r2.closedCohorts).toBe(0);

    const m = new Map((await db.select().from(schema.leagueMembers).where(eq(schema.leagueMembers.cohortId, c.id))).map((x) => [x.userId, x]));
    expect(m.get(users[2].id)).toMatchObject({ finalXp: 50, finalRank: 1, result: "promoted" });
    expect(m.get(users[0].id)!.finalRank).toBeLessThan(m.get(users[1].id)!.finalRank!);
    expect(m.get(users[11].id)).toMatchObject({ finalXp: 0, finalRank: 12, result: "demoted" });
    expect((await prog(users[2].id)).leagueTier).toBe(2);
    expect((await prog(users[11].id)).leagueTier).toBe(0);
    expect(await prog(users[2].id)).toMatchObject({ streakWeeks: 1, bestStreakWeeks: 1, lastStreakWeek: week });
    expect((await prog(users[3].id)).streakWeeks).toBe(0);
    const badges = await db.select().from(schema.userBadges).where(eq(schema.userBadges.userId, users[2].id));
    expect(badges.map((b) => b.badgeKey)).toContain("tier_2");
    const [cc] = await db.select().from(schema.leagueCohorts).where(eq(schema.leagueCohorts.id, c.id));
    expect(cc.status).toBe("closed");
  });

  it("10명 미만 코호트는 이동 없음, 제외 사용자는 순위에서 빠짐", async () => {
    const week = "2020-06-08";
    const { from } = rules.weekRange(week);
    const c = await cohort(week, 0);
    const us = [await makeUser(), await makeUser(), await makeUser({ banned: true })];
    for (const u of us) await db.insert(schema.leagueMembers).values({ cohortId: c.id, userId: u.id, weekStart: week });
    await g.awardXp(us[0].id, "settle", "a", 30, new Date(from.getTime() + HOUR));
    await g.awardXp(us[1].id, "settle", "a", 5, new Date(from.getTime() + HOUR));
    await g.runWeeklyLeagueClose(new Date("2020-06-17T01:00:00Z"));
    const m = await db.select().from(schema.leagueMembers).where(eq(schema.leagueMembers.cohortId, c.id));
    const byUser = new Map(m.map((x) => [x.userId, x]));
    expect(byUser.get(us[0].id)).toMatchObject({ finalRank: 1, result: "stayed" });
    expect(byUser.get(us[1].id)).toMatchObject({ finalRank: 2, result: "stayed" });
    expect(byUser.get(us[2].id)!.finalRank).toBeNull();
  });
});

describe("getLeagueView / getPublicProfile", () => {
  it("실시간 순위와 공개 프로필", async () => {
    const now = new Date("2031-05-07T03:00:00Z");
    const week = rules.weekStartKst(now);
    const a = await makeUser(), b = await makeUser();
    await g.ensureLeagueMembership(a.id, now);
    await g.ensureLeagueMembership(b.id, now);
    await g.awardXp(b.id, "settle", "k", 12, new Date(now.getTime() - HOUR));
    const v = await g.getLeagueView(a.id, now);
    if (v.cohortId) cohortIds.push(v.cohortId);
    expect(v.weekStart).toBe(week);
    const mine = v.rows.find((r) => r.isMe);
    expect(mine?.userId).toBe(a.id);
    expect(v.rows.find((r) => r.userId === b.id)).toMatchObject({ weeklyXp: 12 });
    expect(v.endsAt.getTime()).toBe(rules.weekRange(week).to.getTime());

    const p = await g.getPublicProfile(a.displayName);
    expect(p).toMatchObject({ userId: a.id, resolvedCount: 0, meanBrier: null });
    expect(await g.getPublicProfile("no-such-user-xyz")).toBeNull();
  });
});
