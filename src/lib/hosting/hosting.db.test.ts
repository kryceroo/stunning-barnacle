import { afterAll, describe, expect, it, vi } from "vitest";
import { and, eq, inArray } from "drizzle-orm";

vi.mock("server-only", () => ({}));

const fx = await import("@/lib/scoring/test-fixtures");
const hosting = await import("./index");
const { HOST } = await import("@/lib/policy/hosting");
const { weekStartKst } = await import("@/lib/gamification/rules");
const { db, schema, DAY, makeUser, makeQuestion, addForecast } = fx;

const extraQuestions: string[] = [];
afterAll(async () => {
  if (extraQuestions.length) await db.delete(schema.questions).where(inArray(schema.questions.id, extraQuestions));
  await fx.cleanup();
});

const NOW = new Date();

/** 자격을 모두 갖춘 사용자: 만 19세+, 가입 60일, 확정 30건, 평균 Brier 0.1 */
async function makeEligibleUser(opts: { brier?: number; resolved?: number } = {}) {
  const u = await makeUser();
  await db.update(schema.users)
    .set({ birthYear: NOW.getUTCFullYear() - 30, createdAt: new Date(NOW.getTime() - 60 * DAY) })
    .where(eq(schema.users.id, u.id));
  const n = opts.resolved ?? HOST.minResolved;
  for (let i = 0; i < n; i++) {
    const q = await makeQuestion({ status: "resolved", outcome: true, resolvedAt: new Date(NOW.getTime() - DAY) });
    await db.insert(schema.questionScores).values({ questionId: q.id, userId: u.id, brier: opts.brier ?? 0.1, forecastCount: 1 });
  }
  return u;
}

const input = (title: string, over: Partial<Parameters<typeof hosting.submitHostedQuestion>[1]> = {}) => ({
  title, description: "상세 설명입니다.", category: "us_china" as const,
  resolutionCriteria: "공식 발표 기준으로 YES 판정", resolutionSource: "로이터 보도",
  openAt: NOW, closeAt: new Date(NOW.getTime() + 20 * DAY), resolveBy: new Date(NOW.getTime() + 30 * DAY), ...over,
});
const uniqueTitle = (s: string) => `${s} ${Math.random().toString(36).slice(2, 8)}`;

describe("ensureHostRights / getHostStatus", () => {
  it("자격 충족 시 자동 부여(auto), 멱등", async () => {
    const u = await makeEligibleUser();
    const st = await hosting.getHostStatus(u.id, NOW);
    expect(st.rights).toBe("active");
    expect(st.eligibility.ok).toBe(true);
    expect(st.canSubmit).toBe(true);
    await hosting.ensureHostRights(u.id, NOW);
    const rows = await db.select().from(schema.hostRights).where(eq(schema.hostRights.userId, u.id));
    expect(rows).toHaveLength(1);
    expect(rows[0].source).toBe("auto");
  });

  it("미충족이면 부여하지 않음", async () => {
    const u = await makeEligibleUser({ resolved: 3 });
    const st = await hosting.getHostStatus(u.id, NOW);
    expect(st.rights).toBe("none");
    expect(st.canSubmit).toBe(false);
    expect(st.eligibility.checks.find((c) => c.key === "resolved")?.ok).toBe(false);
  });

  it("차단·보호자 제한·열린 어뷰징 플래그 사용자는 부여하지 않음", async () => {
    const banned = await makeEligibleUser();
    await db.update(schema.users).set({ banned: true }).where(eq(schema.users.id, banned.id));
    await hosting.ensureHostRights(banned.id, NOW);
    const minor = await makeEligibleUser();
    await db.update(schema.users).set({ guardianStatus: "pending" }).where(eq(schema.users.id, minor.id));
    await hosting.ensureHostRights(minor.id, NOW);
    const flagged = await makeEligibleUser();
    await db.insert(schema.abuseFlags).values({ userId: flagged.id, reason: "t", status: "open" });
    await hosting.ensureHostRights(flagged.id, NOW);
    const rows = await db.select().from(schema.hostRights)
      .where(inArray(schema.hostRights.userId, [banned.id, minor.id, flagged.id]));
    expect(rows).toHaveLength(0);
  });

  it("정지된 권한은 자동으로 다시 부여되지 않고 제출도 막힌다", async () => {
    const u = await makeEligibleUser();
    await db.insert(schema.hostRights).values({ userId: u.id, status: "suspended", source: "admin", suspendedReason: "신고 다수", suspendedAt: NOW });
    await hosting.ensureHostRights(u.id, NOW);
    const st = await hosting.getHostStatus(u.id, NOW);
    expect(st.rights).toBe("suspended");
    expect(st.suspendedReason).toBe("신고 다수");
    expect(st.canSubmit).toBe(false);
    const r = await hosting.submitHostedQuestion(u.id, input(uniqueTitle("정지 사용자 질문입니다")), NOW);
    expect(r.ok).toBe(false);
  });
});

describe("submitHostedQuestion", () => {
  it("성공: draft + origin=user + submitted 제출 행, slug 유일", async () => {
    const u = await makeEligibleUser();
    const r = await hosting.submitHostedQuestion(u.id, input(uniqueTitle("Alpha Summit 합의 여부")), NOW);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    extraQuestions.push(r.questionId);
    const [q] = await db.select().from(schema.questions).where(eq(schema.questions.id, r.questionId));
    expect(q).toMatchObject({ status: "draft", origin: "user", createdBy: u.id, hiddenAt: null });
    const [s] = await db.select().from(schema.hostSubmissions).where(eq(schema.hostSubmissions.questionId, r.questionId));
    expect(s).toMatchObject({ hostId: u.id, status: "submitted", weekStart: weekStartKst(NOW) });
    const mine = await hosting.listMySubmissions(u.id);
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ status: "submitted", participants: 0 });
  });

  it("권한 행만으로는 부족: 자격을 잃으면 제출 시점에 거부", async () => {
    const u = await makeEligibleUser();
    await db.insert(schema.hostRights).values({ userId: u.id, status: "active", source: "admin" });
    await db.update(schema.users).set({ banned: true }).where(eq(schema.users.id, u.id));
    const r = await hosting.submitHostedQuestion(u.id, input(uniqueTitle("자격 상실 질문입니다")), NOW);
    expect(r).toMatchObject({ ok: false });
    if (!r.ok) expect(r.errors.join()).toContain("계정 상태");
  });

  it("일정·준법·필수항목 오류를 모아서 반환", async () => {
    const u = await makeEligibleUser();
    const bad = await hosting.submitHostedQuestion(u.id, input("짧", {
      closeAt: new Date(NOW.getTime() + DAY), resolveBy: new Date(NOW.getTime() + DAY),
    }), NOW);
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.errors.length).toBeGreaterThanOrEqual(2);
    const bet = await hosting.submitHostedQuestion(u.id, input(uniqueTitle("이 질문에 베팅 하세요 지금")), NOW);
    expect(bet.ok).toBe(false);
  });

  it("주간 한도 초과·대기 한도 초과 거부", async () => {
    const u = await makeEligibleUser();
    const a = await hosting.submitHostedQuestion(u.id, input(uniqueTitle("Bravo Treaty 서명 여부")), NOW);
    const b = await hosting.submitHostedQuestion(u.id, input(uniqueTitle("Delta Accord 발효 여부")), NOW);
    expect(a.ok && b.ok).toBe(true);
    for (const r of [a, b]) if (r.ok) extraQuestions.push(r.questionId);
    const c = await hosting.submitHostedQuestion(u.id, input(uniqueTitle("Echo Pact 체결 여부")), NOW);
    expect(c).toMatchObject({ ok: false });
    if (!c.ok) expect(c.errors.join()).toContain("주 제출 한도");
    const st = await hosting.getHostStatus(u.id, NOW);
    expect(st.quota).toMatchObject({ usedThisWeek: 2, pending: 2 });
    expect(st.canSubmit).toBe(false);

    // 다음 주에는 주간 한도가 초기화되지만 대기 3건 한도는 유지
    const nextWeek = new Date(NOW.getTime() + 7 * DAY);
    const d = await hosting.submitHostedQuestion(u.id, input(uniqueTitle("Foxtrot Deal 성사 여부"), {
      openAt: nextWeek, closeAt: new Date(nextWeek.getTime() + 20 * DAY), resolveBy: new Date(nextWeek.getTime() + 30 * DAY),
    }), nextWeek);
    expect(d.ok).toBe(true);
    if (d.ok) extraQuestions.push(d.questionId);
    const e = await hosting.submitHostedQuestion(u.id, input(uniqueTitle("Golf Charter 개정 여부"), {
      openAt: nextWeek, closeAt: new Date(nextWeek.getTime() + 20 * DAY), resolveBy: new Date(nextWeek.getTime() + 30 * DAY),
    }), nextWeek);
    expect(e.ok).toBe(false);
    if (!e.ok) expect(e.errors.join()).toContain("심사 대기");
  });

  it("유사 질문 중복 차단, 철회 후에는 같은 제목 재제출 가능", async () => {
    const u = await makeEligibleUser();
    const title = "러시아가 우크라이나와 휴전 합의에 서명할까? " + Math.random().toString(36).slice(2, 8);
    const first = await hosting.submitHostedQuestion(u.id, input(title), NOW);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    extraQuestions.push(first.questionId);
    const dup = await hosting.submitHostedQuestion(u.id, input(title.replace("서명할까", "서명할까요")), NOW);
    expect(dup.ok).toBe(false);
    if (!dup.ok) expect(dup.errors.join()).toContain("비슷한 질문");

    const [sub] = await db.select().from(schema.hostSubmissions).where(eq(schema.hostSubmissions.questionId, first.questionId));
    const wd = await hosting.withdrawSubmission(u.id, sub.id);
    expect(wd).toEqual({ ok: true });
    const again = await hosting.submitHostedQuestion(u.id, input(title), NOW);
    expect(again.ok).toBe(true);
    if (again.ok) extraQuestions.push(again.questionId);
  });
});

describe("withdrawSubmission", () => {
  it("본인의 submitted 만 철회, 질문은 비공개 draft 로 보존, 주간 한도는 되돌려지지 않음", async () => {
    const u = await makeEligibleUser();
    const other = await makeEligibleUser();
    const r = await hosting.submitHostedQuestion(u.id, input(uniqueTitle("Hotel Strait 통항 여부")), NOW);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    extraQuestions.push(r.questionId);
    const [sub] = await db.select().from(schema.hostSubmissions).where(eq(schema.hostSubmissions.questionId, r.questionId));
    expect((await hosting.withdrawSubmission(other.id, sub.id)).ok).toBe(false);
    expect(await hosting.withdrawSubmission(u.id, sub.id)).toEqual({ ok: true });
    const [after] = await db.select().from(schema.hostSubmissions).where(eq(schema.hostSubmissions.id, sub.id));
    expect(after.status).toBe("withdrawn");
    const [q] = await db.select().from(schema.questions).where(eq(schema.questions.id, r.questionId));
    expect(q.status).toBe("draft");
    expect(q.hiddenAt).not.toBeNull();
    expect((await hosting.withdrawSubmission(u.id, sub.id)).ok).toBe(false);
    expect((await hosting.getHostStatus(u.id, NOW)).quota.usedThisWeek).toBe(1);
  });

  it("심사가 끝난 제출은 철회 불가", async () => {
    const u = await makeEligibleUser();
    const q = await makeQuestion({ status: "open", origin: "user", createdBy: u.id });
    const [sub] = await db.insert(schema.hostSubmissions).values({ hostId: u.id, questionId: q.id, status: "approved", weekStart: weekStartKst(NOW) }).returning();
    expect((await hosting.withdrawSubmission(u.id, sub.id)).ok).toBe(false);
  });
});

describe("reportQuestion", () => {
  it("사용자당 1건, 본인 질문·draft·차단·보호자 제한 불가, 5명 누적 시 자동 비공개", async () => {
    const host = await makeUser();
    const q = await makeQuestion({ origin: "user", createdBy: host.id });
    const reporters = [];
    for (let i = 0; i < HOST.reportAutoHide; i++) reporters.push(await makeUser());

    expect((await hosting.reportQuestion(host.id, q.id, "other", "")).ok).toBe(false);
    const banned = await makeUser({ banned: true });
    expect((await hosting.reportQuestion(banned.id, q.id, "other", "")).ok).toBe(false);
    const minor = await makeUser();
    await db.update(schema.users).set({ guardianStatus: "pending" }).where(eq(schema.users.id, minor.id));
    expect((await hosting.reportQuestion(minor.id, q.id, "other", "")).ok).toBe(false);
    const draft = await makeQuestion({ status: "draft" });
    expect((await hosting.reportQuestion(reporters[0].id, draft.id, "other", "")).ok).toBe(false);

    for (let i = 0; i < HOST.reportAutoHide - 1; i++) {
      expect(await hosting.reportQuestion(reporters[i].id, q.id, "misleading", " 오해 소지 ")).toEqual({ ok: true, autoHidden: false });
    }
    expect((await hosting.reportQuestion(reporters[0].id, q.id, "misleading", "")).ok).toBe(false); // 중복
    const [mid] = await db.select().from(schema.questions).where(eq(schema.questions.id, q.id));
    expect(mid.hiddenAt).toBeNull();
    expect(await hosting.reportQuestion(reporters[HOST.reportAutoHide - 1].id, q.id, "illegal", "")).toEqual({ ok: true, autoHidden: true });
    const [end] = await db.select().from(schema.questions).where(eq(schema.questions.id, q.id));
    expect(end.hiddenAt).not.toBeNull();
    expect((await hosting.reportQuestion(reporters[0].id, q.id, "other", "x")).ok).toBe(false);
  });

  it("잘못된 사유 거부", async () => {
    const u = await makeUser();
    const q = await makeQuestion();
    expect((await hosting.reportQuestion(u.id, q.id, "bogus" as never, "")).ok).toBe(false);
  });
});

describe("awardHostXp", () => {
  async function approvedQuestion(hostId: string, participants: number, over: Partial<typeof schema.questions.$inferInsert> = {}) {
    const q = await makeQuestion({ origin: "user", createdBy: hostId, ...over });
    await db.insert(schema.hostSubmissions).values({ hostId, questionId: q.id, status: "approved", weekStart: weekStartKst(NOW) });
    const ids: string[] = [];
    for (let i = 0; i < participants; i++) {
      const p = await makeUser();
      ids.push(p.id);
      await addForecast(q.id, p.id, 60, new Date(NOW.getTime() - 3600_000));
    }
    return { q, ids };
  }
  const hostXp = (userId: string) => db.select().from(schema.xpEvents)
    .where(and(eq(schema.xpEvents.userId, userId), eq(schema.xpEvents.kind, "host")));

  it("참여자 10명 이상이면 +10 한 번만, 출제자 자신·제외 사용자는 세지 않음, 멱등", async () => {
    const host = await makeUser();
    const { q, ids } = await approvedQuestion(host.id, HOST.xpMinParticipants - 1);
    await addForecast(q.id, host.id, 50, new Date(NOW.getTime() - 3600_000)); // 출제자 본인(데이터 이상)
    const banned = await makeUser({ banned: true });
    await addForecast(q.id, banned.id, 50, new Date(NOW.getTime() - 3600_000));
    const minor = await makeUser();
    await db.update(schema.users).set({ guardianStatus: "rejected" }).where(eq(schema.users.id, minor.id));
    await addForecast(q.id, minor.id, 50, new Date(NOW.getTime() - 3600_000));
    const flagged = await makeUser();
    await db.insert(schema.abuseFlags).values({ userId: flagged.id, reason: "t", status: "open" });
    await addForecast(q.id, flagged.id, 50, new Date(NOW.getTime() - 3600_000));

    await hosting.awardHostXp(NOW);
    expect(await hostXp(host.id)).toHaveLength(0); // 9명 + 제외 4명

    const extra = await makeUser();
    await addForecast(q.id, extra.id, 50, new Date(NOW.getTime() - 3600_000));
    await hosting.awardHostXp(NOW);
    const ev = await hostXp(host.id);
    expect(ev).toHaveLength(1);
    expect(ev[0]).toMatchObject({ xp: HOST.xpPerQuestion, refId: q.id });
    await hosting.awardHostXp(NOW);
    expect(await hostXp(host.id)).toHaveLength(1);
    expect(ids.length).toBe(HOST.xpMinParticipants - 1);
  });

  it("주간 상한(30) 적용, 비공개·draft 질문은 제외", async () => {
    const host = await makeUser();
    const made = [];
    for (let i = 0; i < 4; i++) made.push(await approvedQuestion(host.id, HOST.xpMinParticipants));
    const hidden = await approvedQuestion(host.id, HOST.xpMinParticipants, { hiddenAt: new Date() });
    const draft = await approvedQuestion(host.id, HOST.xpMinParticipants, { status: "draft" });
    await hosting.awardHostXp(NOW);
    const ev = await hostXp(host.id);
    expect(ev.reduce((a, e) => a + e.xp, 0)).toBe(HOST.xpWeeklyCap);
    expect(ev).toHaveLength(3);
    const refs = new Set(ev.map((e) => e.refId));
    expect(refs.has(hidden.q.id)).toBe(false);
    expect(refs.has(draft.q.id)).toBe(false);
  });

  it("차단된 출제자에게는 지급하지 않음", async () => {
    const host = await makeUser({ banned: true });
    await approvedQuestion(host.id, HOST.xpMinParticipants);
    await hosting.awardHostXp(NOW);
    expect(await hostXp(host.id)).toHaveLength(0);
  });
});
