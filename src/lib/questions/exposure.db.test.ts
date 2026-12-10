/** 5차: 공개 노출 경로(draft·hiddenAt 제외) + 보호자 제한·출제자 본인 예측 차단·순위/프로필 제외 */
import { afterAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";

vi.mock("server-only", () => ({}));

const fx = await import("@/lib/scoring/test-fixtures");
const queries = await import("./queries");
const svc = await import("@/lib/forecasts/service");
const scoring = await import("@/lib/scoring");
const gami = await import("@/lib/gamification");
const v1 = await import("@/app/api/v1/_lib/data");
const sitemapMod = await import("@/app/sitemap");
const publicList = await import("@/app/api/public/questions/route");
const publicOne = await import("@/app/api/public/questions/[slug]/route");
const publicCsv = await import("@/app/api/public/questions/[slug]/history.csv/route");
const { db, schema, makeUser, makeQuestion, addForecast } = fx;

afterAll(fx.cleanup);

const NOW = new Date();

async function setup() {
  const host = await makeUser();
  const pub = await makeQuestion({ origin: "user", createdBy: host.id });
  const hidden = await makeQuestion({ origin: "user", createdBy: host.id, hiddenAt: NOW, hiddenReason: "신고 누적" });
  const draft = await makeQuestion({ origin: "user", createdBy: host.id, status: "draft" });
  const hiddenResolved = await makeQuestion({ status: "resolved", outcome: true, resolvedAt: NOW, hiddenAt: NOW });
  return { host, pub, hidden, draft, hiddenResolved };
}
const slugs = (rows: { slug: string }[]) => rows.map((r) => r.slug);

describe("공개 노출 경로", () => {
  it("listQuestions / getQuestionBySlug: draft·hidden 제외", async () => {
    const s = await setup();
    const list = slugs(await queries.listQuestions({ status: ["open", "closed", "resolved", "draft"], limit: 200 }));
    expect(list).toContain(s.pub.slug);
    for (const q of [s.hidden, s.draft, s.hiddenResolved]) expect(list).not.toContain(q.slug);
    expect(await queries.getQuestionBySlug(s.pub.slug)).not.toBeNull();
    for (const q of [s.hidden, s.draft]) expect(await queries.getQuestionBySlug(q.slug)).toBeNull();
  });

  it("getQuestionForViewer: 관리자는 전부, 출제자는 자기 draft 만, 타인·비로그인은 불가", async () => {
    const s = await setup();
    const admin = { id: "00000000-0000-0000-0000-000000000001", role: "admin" };
    const other = await makeUser();
    expect(await queries.getQuestionForViewer(s.hidden.slug, admin)).not.toBeNull();
    expect(await queries.getQuestionForViewer(s.draft.slug, admin)).not.toBeNull();
    expect(await queries.getQuestionForViewer(s.draft.slug, { id: s.host.id, role: "user" })).not.toBeNull();
    expect(await queries.getQuestionForViewer(s.hidden.slug, { id: s.host.id, role: "user" })).toBeNull();
    expect(await queries.getQuestionForViewer(s.draft.slug, { id: other.id, role: "user" })).toBeNull();
    expect(await queries.getQuestionForViewer(s.draft.slug, null)).toBeNull();
    expect(await queries.getQuestionForViewer(s.pub.slug, null)).not.toBeNull();
    expect(await queries.getQuestionForViewer("no-such-slug-xyz", admin)).toBeNull();
  });

  it("v1 목록·내보내기, 사이트맵에서 제외", async () => {
    const s = await setup();
    const rows = slugs(await v1.listV1Questions({ limit: 500, offset: 0 }));
    expect(rows).toContain(s.pub.slug);
    for (const q of [s.hidden, s.draft, s.hiddenResolved]) expect(rows).not.toContain(q.slug);

    const exported: string[] = [];
    for await (const chunk of v1.streamResolvedExportRows({})) exported.push(...chunk.map((r) => r.slug));
    expect(exported).not.toContain(s.hiddenResolved.slug);

    const map = (await sitemapMod.default()).map((e) => e.url);
    expect(map.some((u) => u.includes(encodeURIComponent(s.pub.slug)))).toBe(true);
    for (const q of [s.hidden, s.draft, s.hiddenResolved]) expect(map.some((u) => u.includes(encodeURIComponent(q.slug)))).toBe(false);
  });

  it("공개 API 라우트: 목록·상세·CSV 모두 숨김/draft 는 노출 안 됨", async () => {
    const s = await setup();
    const list = await publicList.GET(new NextRequest("http://x/api/public/questions"));
    const body = (await list.json()) as { questions: { slug: string }[] };
    expect(slugs(body.questions)).toContain(s.pub.slug);
    for (const q of [s.hidden, s.draft, s.hiddenResolved]) expect(slugs(body.questions)).not.toContain(q.slug);

    const ctx = (slug: string) => ({ params: Promise.resolve({ slug }) });
    expect((await publicOne.GET(new NextRequest("http://x"), ctx(s.pub.slug))).status).toBe(200);
    expect((await publicCsv.GET(new NextRequest("http://x"), ctx(s.pub.slug))).status).toBe(200);
    for (const q of [s.hidden, s.draft]) {
      expect((await publicOne.GET(new NextRequest("http://x"), ctx(q.slug))).status).toBe(404);
      expect((await publicCsv.GET(new NextRequest("http://x"), ctx(q.slug))).status).toBe(404);
    }
  });
});

describe("submitForecast 제한", () => {
  it("이용자 출제 질문: 출제자 본인 예측 불가, 다른 사용자는 가능", async () => {
    const host = await makeUser();
    const other = await makeUser();
    const q = await makeQuestion({ origin: "user", createdBy: host.id });
    const own = await svc.submitForecast({ userId: host.id, questionId: q.id, probability: 50 });
    expect(own).toMatchObject({ ok: false, error: "own_question" });
    expect((await svc.submitForecast({ userId: other.id, questionId: q.id, probability: 50 })).ok).toBe(true);
  });

  it("공식 질문은 createdBy 와 무관하게 예측 가능 (운영팀 계정)", async () => {
    const admin = await makeUser();
    const q = await makeQuestion({ origin: "official", createdBy: admin.id });
    expect((await svc.submitForecast({ userId: admin.id, questionId: q.id, probability: 50 })).ok).toBe(true);
  });

  it("보호자 동의 전·거부는 예측 불가, 동의 완료·해당 없음은 가능", async () => {
    const q = await makeQuestion();
    for (const [status, ok] of [["pending", false], ["rejected", false], ["approved", true], ["none", true]] as const) {
      const u = await makeUser();
      await db.update(schema.users).set({ guardianStatus: status }).where(eq(schema.users.id, u.id));
      const r = await svc.submitForecast({ userId: u.id, questionId: q.id, probability: 50 });
      expect(r.ok).toBe(ok);
      if (!r.ok) expect(r.error).toBe("guardian_restricted");
    }
  });

  it("숨김 질문에는 예측 불가", async () => {
    const u = await makeUser();
    const q = await makeQuestion({ hiddenAt: NOW });
    expect(await svc.submitForecast({ userId: u.id, questionId: q.id, probability: 50 })).toMatchObject({ ok: false, error: "not_open" });
  });
});

describe("보호자 제한 사용자 제외", () => {
  it("리더보드·집계·공개 프로필·리그에서 제외", async () => {
    const restricted = await makeUser();
    const normal = await makeUser();
    await db.update(schema.users).set({ guardianStatus: "pending" }).where(eq(schema.users.id, restricted.id));
    // 5개 판정 질문에서 모두 좋은 점수
    for (let i = 0; i < 5; i++) {
      const q = await makeQuestion({ status: "resolved", outcome: true, resolvedAt: NOW });
      await db.insert(schema.questionScores).values([
        { questionId: q.id, userId: restricted.id, brier: 0.01, forecastCount: 1 },
        { questionId: q.id, userId: normal.id, brier: 0.05, forecastCount: 1 },
      ]);
    }
    const board = await scoring.getLeaderboard({ period: "all", limit: 100000 });
    const ids = board.map((r) => r.userId);
    expect(ids).toContain(normal.id);
    expect(ids).not.toContain(restricted.id);

    // 집계: 최신 예측에서 제한 사용자 제외
    const oq = await makeQuestion();
    await addForecast(oq.id, restricted.id, 90, new Date(NOW.getTime() - 3600_000));
    await addForecast(oq.id, normal.id, 20, new Date(NOW.getTime() - 3600_000));
    const agg = await scoring.recordAggregateSnapshot(oq.id);
    expect(agg.forecasterCount).toBe(1);
    expect(agg.mean).toBeCloseTo(0.2, 6);

    // 공개 프로필
    expect(await gami.getPublicProfile(restricted.displayName)).toBeNull();
    expect(await gami.getPublicProfile(normal.displayName)).not.toBeNull();
    // 동의 완료 후에는 다시 노출
    await db.update(schema.users).set({ guardianStatus: "approved" }).where(eq(schema.users.id, restricted.id));
    expect(await gami.getPublicProfile(restricted.displayName)).not.toBeNull();
    await db.update(schema.users).set({ guardianStatus: "rejected" }).where(eq(schema.users.id, restricted.id));

    // 리그: 코호트 배정·XP 지급 제외
    await gami.ensureLeagueMembership(restricted.id, NOW);
    const members = await db.select().from(schema.leagueMembers).where(eq(schema.leagueMembers.userId, restricted.id));
    expect(members).toHaveLength(0);
    expect(await gami.awardXp(restricted.id, "host", "x", 10, NOW)).toBe(false);
    await gami.ensureLeagueMembership(normal.id, NOW);
    expect((await db.select().from(schema.leagueMembers).where(eq(schema.leagueMembers.userId, normal.id)))).toHaveLength(1);
  });
});
