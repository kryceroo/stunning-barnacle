import { afterAll, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { eq, inArray } from "drizzle-orm";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/site", () => ({ siteOrigin: async () => "https://forecast.test" }));

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://forecast:forecast@localhost:5432/forecast_test";
const { db } = await import("@/db");
const { users, guardianConsents, emailOutbox, questions } = await import("@/db/schema");
const g = await import("./index");

const tag = crypto.randomUUID().slice(0, 8);
const userIds: string[] = [];
const questionIds: string[] = [];
const guardianEmails: string[] = [];
let n = 0;
const DAY = 86_400_000;

async function mk(o: Partial<typeof users.$inferInsert> = {}) {
  const i = ++n;
  const [u] = await db.insert(users).values({
    email: `g-${tag}-${i}@kid.test`, passwordHash: "x", displayName: `kid${tag}${i}`, birthYear: 2016, guardianStatus: "pending", ...o,
  }).returning();
  userIds.push(u.id);
  return u;
}
const gEmail = (s: string) => { const e = `parent-${tag}-${s}@guard.test`; guardianEmails.push(e); return e; };
const consents = (uid: string) => db.select().from(guardianConsents).where(eq(guardianConsents.userId, uid));
const outbox = (email: string) => db.select().from(emailOutbox).where(eq(emailOutbox.toEmail, email));
const userOf = async (id: string) => (await db.select().from(users).where(eq(users.id, id)))[0];
/** outbox 본문에서 토큰 추출 */
async function tokenFor(email: string, idx = -1) {
  const rows = (await outbox(email)).sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  const row = idx < 0 ? rows[rows.length + idx] : rows[idx];
  return /\/guardian\/consent\/([\w-]+)/.exec(row.body)![1];
}

afterAll(async () => {
  if (questionIds.length) await db.delete(questions).where(inArray(questions.id, questionIds));
  if (guardianEmails.length) await db.delete(emailOutbox).where(inArray(emailOutbox.toEmail, guardianEmails));
  if (userIds.length) await db.delete(users).where(inArray(users.id, userIds));
});

describe("maskEmail", () => {
  it("마스킹", () => {
    expect(g.maskEmail("alice@example.com")).toBe("a***@e***.com");
    expect(g.maskEmail("bob@mail.co.kr")).toBe("b***@m***.kr");
  });
});

describe("requestGuardianConsent", () => {
  it("해시만 저장하고 outbox 에 링크·안내를 적재한다", async () => {
    const u = await mk();
    const ge = gEmail("a");
    expect(await g.requestGuardianConsent({ userId: u.id, guardianEmail: ge.toUpperCase() })).toEqual({ ok: true });
    const [c] = await consents(u.id);
    expect(c).toMatchObject({ status: "pending", method: "email_token", guardianEmail: ge, consentVersion: g.GUARDIAN.consentVersion });
    expect(c.expiresAt.getTime() - c.requestedAt.getTime()).toBe(g.GUARDIAN.tokenTtlDays * DAY);
    const [mail] = await outbox(ge);
    expect(mail.kind).toBe("guardian_consent");
    expect(mail.status).toBe("queued");
    const token = await tokenFor(ge);
    expect(token.length).toBeGreaterThanOrEqual(43);
    expect(mail.body).toContain(`https://forecast.test/guardian/consent/${token}`);
    expect(mail.body).toContain("7일");
    expect(mail.body).toContain("거부");
    expect(c.tokenHash).toBe(createHash("sha256").update(token).digest("hex"));
    expect(c.tokenHash).not.toContain(token);
  });

  it("본인 이메일·잘못된 형식·비대상 계정은 거절", async () => {
    const u = await mk();
    expect((await g.requestGuardianConsent({ userId: u.id, guardianEmail: u.email })).ok).toBe(false);
    expect((await g.requestGuardianConsent({ userId: u.id, guardianEmail: "not-an-email" })).ok).toBe(false);
    const adult = await mk({ guardianStatus: "none" });
    expect((await g.requestGuardianConsent({ userId: adult.id, guardianEmail: gEmail("x") })).ok).toBe(false);
    expect(await consents(u.id)).toHaveLength(0);
  });

  it("새 요청은 이전 pending 을 superseded 로", async () => {
    const u = await mk();
    await g.requestGuardianConsent({ userId: u.id, guardianEmail: gEmail("b1") });
    await g.requestGuardianConsent({ userId: u.id, guardianEmail: gEmail("b2") });
    const rows = await consents(u.id);
    expect(rows.filter((r) => r.status === "pending")).toHaveLength(1);
    expect(rows.filter((r) => r.status === "superseded")).toHaveLength(1);
  });
});

describe("getConsentByToken / decideConsent", () => {
  it("자녀 닉네임·만료만 노출, 모르는 토큰은 null", async () => {
    const u = await mk();
    const ge = gEmail("c");
    await g.requestGuardianConsent({ userId: u.id, guardianEmail: ge });
    const view = await g.getConsentByToken(await tokenFor(ge));
    expect(view).toMatchObject({ status: "pending", childDisplayName: u.displayName });
    expect(Object.keys(view!).sort()).toEqual(["childDisplayName", "expiresAt", "status"]);
    expect(await g.getConsentByToken("x".repeat(43))).toBeNull();
  });

  it("동의: users.guardianStatus approved, 같은 결정은 멱등, 다른 결정은 오류", async () => {
    const u = await mk();
    const ge = gEmail("d");
    await g.requestGuardianConsent({ userId: u.id, guardianEmail: ge });
    const t = await tokenFor(ge);
    expect(await g.decideConsent(t, "approve", { ip: "1.2.3.4" })).toEqual({ ok: true });
    expect((await userOf(u.id)).guardianStatus).toBe("approved");
    expect(await g.decideConsent(t, "approve", { ip: "9.9.9.9" })).toEqual({ ok: true });
    expect((await g.decideConsent(t, "reject", { ip: null })).ok).toBe(false);
    const [c] = await consents(u.id);
    expect(c).toMatchObject({ status: "approved", decidedIp: "1.2.3.4" });
    expect((await userOf(u.id)).guardianStatus).toBe("approved");
  });

  it("거부: rejected 로 제한 유지", async () => {
    const u = await mk();
    const ge = gEmail("e");
    await g.requestGuardianConsent({ userId: u.id, guardianEmail: ge });
    const t = await tokenFor(ge);
    expect(await g.decideConsent(t, "reject", { ip: null })).toEqual({ ok: true });
    expect((await userOf(u.id)).guardianStatus).toBe("rejected");
    expect((await g.decideConsent(t, "approve", { ip: null })).ok).toBe(false);
    expect((await userOf(u.id)).guardianStatus).toBe("rejected");
  });

  it("만료·대체된 링크는 반영되지 않는다", async () => {
    const u = await mk();
    const ge = gEmail("f");
    const t0 = new Date("2026-01-01T00:00:00Z");
    await g.requestGuardianConsent({ userId: u.id, guardianEmail: ge, now: t0 });
    const old = await tokenFor(ge);
    const late = new Date(t0.getTime() + 8 * DAY);
    expect((await g.getConsentByToken(old, late))!.status).toBe("expired");
    expect((await g.decideConsent(old, "approve", { ip: null, now: late })).ok).toBe(false);
    await g.resendGuardianConsent(u.id, late);
    expect((await g.decideConsent(old, "approve", { ip: null, now: late })).ok).toBe(false);
    expect((await userOf(u.id)).guardianStatus).toBe("pending");
    expect(await g.decideConsent(await tokenFor(ge), "approve", { ip: null, now: late })).toEqual({ ok: true });
  });
});

describe("재발송 / 상태", () => {
  it("최소 간격과 총 횟수 제한, 마스킹된 상태", async () => {
    const u = await mk();
    const ge = gEmail("h");
    const t0 = new Date("2026-02-01T00:00:00Z");
    await g.requestGuardianConsent({ userId: u.id, guardianEmail: ge, now: t0 });
    let s = await g.getGuardianState(u.id, t0);
    expect(s).toMatchObject({ status: "pending", canResend: false, guardianEmailMasked: expect.stringMatching(/^p\*\*\*@g\*\*\*\.test$/) });
    expect(s.purgeAt!.getTime()).toBe(u.createdAt.getTime() + g.GUARDIAN.purgeAfterDays * DAY);
    expect(JSON.stringify(s)).not.toContain(ge);
    expect((await g.resendGuardianConsent(u.id, new Date(t0.getTime() + 10 * 60_000))).ok).toBe(false);
    let now = t0;
    for (let i = 0; i < g.GUARDIAN.resendMaxTotal; i++) {
      now = new Date(now.getTime() + (g.GUARDIAN.resendMinIntervalMinutes + 1) * 60_000);
      expect((await g.getGuardianState(u.id, now)).canResend).toBe(true);
      expect(await g.resendGuardianConsent(u.id, now)).toEqual({ ok: true });
    }
    now = new Date(now.getTime() + DAY);
    expect((await g.getGuardianState(u.id, now)).canResend).toBe(false);
    expect((await g.resendGuardianConsent(u.id, now)).ok).toBe(false);
    expect((await outbox(ge)).length).toBe(1 + g.GUARDIAN.resendMaxTotal);
    expect((await consents(u.id)).filter((r) => r.status === "pending")).toHaveLength(1);
    s = await g.getGuardianState(u.id, now);
    expect(s.status).toBe("pending");
  });

  it("14세 이상(none)은 상태 none", async () => {
    const u = await mk({ guardianStatus: "none" });
    expect(await g.getGuardianState(u.id)).toMatchObject({ status: "none", guardianEmailMasked: null, purgeAt: null, canResend: false });
  });
});

describe("expireAndPurgeConsents", () => {
  it("만료 표시 + 30일 지난 pending/rejected 파기, 승인·최근 계정은 유지, 멱등", async () => {
    const base = new Date("2027-01-01T00:00:00Z");
    const old = new Date(base.getTime() - 31 * DAY);
    const recent = new Date(base.getTime() - 5 * DAY);
    const pOld = await mk({ createdAt: old });
    const rOld = await mk({ createdAt: old, guardianStatus: "rejected" });
    const aOld = await mk({ createdAt: old, guardianStatus: "approved" });
    const pNew = await mk({ createdAt: recent });
    const emails: Record<string, string> = {};
    for (const [k, u] of Object.entries({ pOld, rOld, aOld, pNew })) {
      emails[k] = gEmail(`p-${k.toLowerCase()}`);
      await g.requestGuardianConsent({ userId: u.id, guardianEmail: emails[k], now: old });
    }
    // approved 사용자는 요청 자체가 거절되므로 직접 행 삽입
    await db.insert(guardianConsents).values({ userId: aOld.id, guardianEmail: emails.aOld, tokenHash: `h-${tag}-a`, status: "approved", consentVersion: "v", requestedAt: old, expiresAt: new Date(old.getTime() + 7 * DAY) });
    await db.update(guardianConsents).set({ requestedAt: old, expiresAt: new Date(old.getTime() + 7 * DAY) }).where(inArray(guardianConsents.userId, [pOld.id, rOld.id, pNew.id]));
    const r1 = await g.expireAndPurgeConsents(base);
    expect(r1.purged).toBeGreaterThanOrEqual(2);
    expect(r1.expired).toBeGreaterThanOrEqual(2);
    expect(await db.select().from(users).where(eq(users.id, pOld.id))).toHaveLength(0);
    expect(await db.select().from(users).where(eq(users.id, rOld.id))).toHaveLength(0);
    expect(await consents(pOld.id)).toHaveLength(0); // cascade
    expect(await outbox(emails.pOld)).toHaveLength(0);
    expect(await db.select().from(users).where(eq(users.id, aOld.id))).toHaveLength(1);
    expect(await db.select().from(users).where(eq(users.id, pNew.id))).toHaveLength(1);
    expect((await consents(pNew.id))[0].status).toBe("expired");
    expect(await outbox(emails.pNew)).toHaveLength(1);
    expect(await g.expireAndPurgeConsents(base)).toEqual({ expired: 0, purged: 0 });
  });

  it("보호자 제한 사용자는 질문을 만들 수 없고, 질문이 있는 사용자는 삭제하지 않는다(FK 보호)", async () => {
    const base = new Date("2027-06-01T00:00:00Z");
    const old = new Date(base.getTime() - 40 * DAY);
    const owner = await mk({ createdAt: old });
    const [q] = await db.insert(questions).values({
      slug: `g-${tag}-q`, title: "t", description: "", resolutionCriteria: "c", resolutionSource: "s", category: "us_china", status: "draft",
      openAt: old, closeAt: base, resolveBy: base, createdBy: owner.id,
    }).returning();
    questionIds.push(q.id);
    const plain = await mk({ createdAt: old });
    const r = await g.expireAndPurgeConsents(base);
    expect(r.purged).toBeGreaterThanOrEqual(1);
    expect(await db.select().from(users).where(eq(users.id, plain.id))).toHaveLength(0);
    expect(await db.select().from(users).where(eq(users.id, owner.id))).toHaveLength(1); // 삭제 시 FK 위반 대신 보존
    // 일반 보호자 제한 계정이 만든 질문은 없다
    const kids = await db.select({ id: questions.id }).from(questions).where(eq(questions.createdBy, plain.id));
    expect(kids).toHaveLength(0);
  });
});
