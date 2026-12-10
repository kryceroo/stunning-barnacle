import { afterAll, describe, expect, it, vi } from "vitest";
import { eq, inArray } from "drizzle-orm";

vi.mock("server-only", () => ({}));

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://forecast:forecast@localhost:5432/forecast_test";
const { db } = await import("@/db");
const { users, questions, hostSubmissions, hostRights, questionReports, emailOutbox } = await import("@/db/schema");
const H = await import("./hosting");

const tag = crypto.randomUUID().slice(0, 6);
const userIds: string[] = [];
const qIds: string[] = [];
const outboxIds: string[] = [];
const day = 86400e3;

async function mkUser(n: string, o: Partial<typeof users.$inferInsert> = {}) {
  const [u] = await db.insert(users).values({
    email: `hst-${tag}-${n}@test.local`, passwordHash: "x", displayName: `hst${tag}${n}`, birthYear: 1990, ...o,
  }).returning({ id: users.id });
  userIds.push(u.id);
  return u.id;
}
async function mkSub(hostId: string, n: string, o: Partial<typeof questions.$inferInsert> = {}) {
  const now = Date.now();
  const [q] = await db.insert(questions).values({
    slug: `hst-${tag}-${n}`, title: `이용자 출제 테스트 질문 ${tag}${n}`, description: "설명", category: "us_china",
    resolutionCriteria: "공식 발표 기준으로 판정한다", resolutionSource: "공식 발표", status: "draft",
    openAt: new Date(now - day), closeAt: new Date(now + 10 * day), resolveBy: new Date(now + 12 * day),
    createdBy: hostId, origin: "user", ...o,
  }).returning({ id: questions.id });
  qIds.push(q.id);
  const [s] = await db.insert(hostSubmissions).values({ hostId, questionId: q.id, weekStart: "2026-12-07" }).returning({ id: hostSubmissions.id });
  return { qid: q.id, sid: s.id };
}
afterAll(async () => {
  if (outboxIds.length) await db.delete(emailOutbox).where(inArray(emailOutbox.id, outboxIds));
  if (qIds.length) await db.delete(questions).where(inArray(questions.id, qIds)); // submissions·reports cascade
  if (userIds.length) await db.delete(users).where(inArray(users.id, userIds));
});

describe("이용자 출제 운영 (DB)", () => {
  it("승인: 공개(open)·origin 유지·과거 openAt 은 now, 큐 조회·재승인 불가", async () => {
    const admin = await mkUser("adm", { role: "admin" });
    const host = await mkUser("h1");
    const { qid, sid } = await mkSub(host, "a");
    const queue = (await H.listSubmissionQueue("submitted")).filter((r) => r.id === sid);
    expect(queue).toHaveLength(1);
    expect(queue[0].hostName).toBe(`hst${tag}h1`);
    expect(queue[0].complianceIssues).toEqual([]);
    const before = Date.now();
    expect((await H.approveSubmission(admin, sid)).ok).toBe(true);
    const [q] = await db.select().from(questions).where(eq(questions.id, qid));
    expect(q.status).toBe("open");
    expect(q.origin).toBe("user");
    expect(q.openAt.getTime()).toBeGreaterThanOrEqual(before - 1000);
    const [s] = await db.select().from(hostSubmissions).where(eq(hostSubmissions.id, sid));
    expect(s.status).toBe("approved");
    expect(s.reviewerId).toBe(admin);
    expect((await H.approveSubmission(admin, sid)).ok).toBe(false);
  });

  it("승인 거부: 준법 위반·차단 출제자·짧은 기간", async () => {
    const admin = await mkUser("adm2", { role: "admin" });
    const host = await mkUser("h2");
    const bad = await mkSub(host, "bad", { title: "베팅 배당 잭팟 질문" });
    const r = await H.approveSubmission(admin, bad.sid);
    expect(r.ok).toBe(false);
    const banned = await mkUser("h3", { banned: true });
    const b = await mkSub(banned, "ban");
    expect((await H.approveSubmission(admin, b.sid)).ok).toBe(false);
    const short = await mkSub(host, "short", { closeAt: new Date(Date.now() + day) });
    expect((await H.approveSubmission(admin, short.sid)).ok).toBe(false);
    const [q] = await db.select().from(questions).where(eq(questions.id, short.qid));
    expect(q.status).toBe("draft");
  });

  it("반려: 사유 5자 이상, 질문은 draft 유지", async () => {
    const admin = await mkUser("adm3", { role: "admin" });
    const host = await mkUser("h4");
    const { qid, sid } = await mkSub(host, "rej");
    expect((await H.rejectSubmission(admin, sid, "짧음")).ok).toBe(false);
    expect((await H.rejectSubmission(admin, sid, "판정 기준이 모호합니다")).ok).toBe(true);
    const [q] = await db.select().from(questions).where(eq(questions.id, qid));
    expect(q.status).toBe("draft");
    const [s] = await db.select().from(hostSubmissions).where(eq(hostSubmissions.id, sid));
    expect(s.status).toBe("rejected");
    expect(s.reviewNote).toContain("모호");
    expect((await H.rejectSubmission(admin, sid, "한 번 더 반려합니다")).ok).toBe(false);
  });

  it("출제권: 부여 거부 조건·정지·해제", async () => {
    const admin = await mkUser("adm4", { role: "admin" });
    const okU = await mkUser("g1");
    expect((await H.grantHostRights(admin, okU)).ok).toBe(true);
    const [r] = await db.select().from(hostRights).where(eq(hostRights.userId, okU));
    expect(r.source).toBe("admin");
    expect((await H.grantHostRights(admin, await mkUser("g2", { banned: true }))).ok).toBe(false);
    expect((await H.grantHostRights(admin, await mkUser("g3", { guardianStatus: "pending" }))).ok).toBe(false);
    expect((await H.grantHostRights(admin, await mkUser("g4", { birthYear: new Date().getFullYear() - 15 }))).ok).toBe(false);
    expect((await H.suspendHostRights(admin, okU, "짧")).ok).toBe(false);
    expect((await H.suspendHostRights(admin, okU, "반복적인 부적절 출제")).ok).toBe(true);
    expect((await H.listHostRights()).find((x) => x.userId === okU)?.status).toBe("suspended");
    expect((await H.reinstateHostRights(admin, okU)).ok).toBe(true);
    expect((await H.reinstateHostRights(admin, okU)).ok).toBe(false);
    expect((await H.findUserByEmailOrName(`hst-${tag}-g1@test.local`))?.id).toBe(okU);
  });

  it("신고: 그룹화·dismiss·hide·restore·annul", async () => {
    const admin = await mkUser("adm5", { role: "admin" });
    const host = await mkUser("h5");
    const reporters = [await mkUser("r1"), await mkUser("r2"), await mkUser("r3")];
    const { qid } = await mkSub(host, "rep", { status: "open" });
    await db.insert(questionReports).values([
      { questionId: qid, reporterId: reporters[0], reason: "illegal" },
      { questionId: qid, reporterId: reporters[1], reason: "illegal", detail: "근거 없음" },
      { questionId: qid, reporterId: reporters[2], reason: "other" },
    ]);
    const g = (await H.listReports("open")).find((x) => x.questionId === qid)!;
    expect(g.total).toBe(3);
    expect(g.reasons[0]).toMatchObject({ reason: "illegal", count: 2 });
    expect(g.hostName).toBe(`hst${tag}h5`);

    expect((await H.handleReport(admin, qid, "hide", "x")).ok).toBe(false);
    expect((await H.handleReport(admin, qid, "hide", "신고 다수 확인 후 조치")).ok).toBe(true);
    const [hq] = await db.select().from(questions).where(eq(questions.id, qid));
    expect(hq.hiddenAt).not.toBeNull();
    expect(hq.hiddenReason).toContain("조치");
    expect((await H.listReports("actioned")).some((x) => x.questionId === qid)).toBe(true);
    expect((await H.listHiddenQuestions()).some((x) => x.id === qid)).toBe(true);

    // restore: 열린 신고 기각
    await db.insert(questionReports).values({ questionId: qid, reporterId: host, reason: "other" });
    expect((await H.restoreQuestion(admin, qid)).ok).toBe(true);
    const [rq] = await db.select().from(questions).where(eq(questions.id, qid));
    expect(rq.hiddenAt).toBeNull();
    expect((await H.listReports("dismissed")).some((x) => x.questionId === qid)).toBe(true);
    expect((await H.restoreQuestion(admin, qid)).ok).toBe(false);

    // dismiss / annul
    const d = await mkSub(host, "dis", { status: "open" });
    await db.insert(questionReports).values({ questionId: d.qid, reporterId: reporters[0], reason: "other" });
    expect((await H.handleReport(admin, d.qid, "dismiss", "")).ok).toBe(true);
    expect((await H.listReports("open")).some((x) => x.questionId === d.qid)).toBe(false);
    const a = await mkSub(host, "ann", { status: "open" });
    await db.insert(questionReports).values({ questionId: a.qid, reporterId: reporters[0], reason: "illegal" });
    expect((await H.handleReport(admin, a.qid, "annul", "불법 정보로 무효")).ok).toBe(true);
    const [aq] = await db.select().from(questions).where(eq(questions.id, a.qid));
    expect(aq.status).toBe("annulled");
  });

  it("발송 대기 메일 처리", async () => {
    const [m] = await db.insert(emailOutbox).values({ toEmail: `ob-${tag}@test.local`, subject: "s", body: "link", kind: "guardian_consent" }).returning({ id: emailOutbox.id });
    outboxIds.push(m.id);
    expect((await H.listOutbox("queued")).some((x) => x.id === m.id)).toBe(true);
    expect((await H.markOutboxSent(m.id)).ok).toBe(true);
    expect((await H.markOutboxSent(m.id)).ok).toBe(false);
    expect((await H.listOutbox("sent")).some((x) => x.id === m.id)).toBe(true);
  });
});
