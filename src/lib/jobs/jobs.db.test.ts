import { afterAll, describe, expect, it, vi } from "vitest";
import { eq, inArray } from "drizzle-orm";

vi.mock("server-only", () => ({}));
const abuse = vi.hoisted(() => ({ fail: false }));
vi.mock("@/lib/admin/abuse", () => ({
  runAbuseScan: async () => {
    if (abuse.fail) throw new Error("scan boom");
    return { created: 0, skippedDuplicates: 0, byReason: {} };
  },
}));

const fx = await import("@/lib/scoring/test-fixtures");
const jobs = await import("./index");
const queries = await import("@/lib/questions/queries");
const { db, schema, HOUR, DAY, makeUser, makeQuestion, addForecast } = fx;

const extraApiKeys: string[] = [];
const extraAttempts: string[] = [];
const jobRunIds: string[] = [];
afterAll(async () => {
  if (extraAttempts.length) await db.delete(schema.loginAttempts).where(inArray(schema.loginAttempts.id, extraAttempts));
  if (extraApiKeys.length) await db.delete(schema.apiKeys).where(inArray(schema.apiKeys.id, extraApiKeys));
  if (jobRunIds.length) await db.delete(schema.jobRuns).where(inArray(schema.jobRuns.id, jobRunIds));
  await fx.cleanup();
});

const snaps = (qid: string) => db.select().from(schema.aggregateSnapshots).where(eq(schema.aggregateSnapshots.questionId, qid));
const statusOf = async (id: string) => (await db.select().from(schema.questions).where(eq(schema.questions.id, id)))[0].status;

describe("closeExpiredQuestions", () => {
  it("마감 지난 open 만 closed 로 바꾸고 스냅샷 1회 기록", async () => {
    const now = new Date();
    const expired = await makeQuestion({ closeAt: new Date(now.getTime() - HOUR) });
    const alive = await makeQuestion({ closeAt: new Date(now.getTime() + HOUR) });
    const u = await makeUser();
    await addForecast(expired.id, u.id, 70, new Date(now.getTime() - 5 * HOUR));
    const ids = await jobs.closeExpiredQuestions(now);
    expect(ids).toContain(expired.id);
    expect(ids).not.toContain(alive.id);
    expect(await statusOf(expired.id)).toBe("closed");
    expect(await statusOf(alive.id)).toBe("open");
    expect(await snaps(expired.id)).toHaveLength(1);
    expect(await jobs.closeExpiredQuestions(now)).not.toContain(expired.id);
    expect(await snaps(expired.id)).toHaveLength(1);
  });
});

describe("takeDailySnapshots", () => {
  it("최근 20시간 내 스냅샷 없는 open 질문만, 예측자 0명은 건너뜀", async () => {
    const now = new Date();
    const stale = await makeQuestion();
    const fresh = await makeQuestion();
    const empty = await makeQuestion();
    const u = await makeUser();
    await addForecast(stale.id, u.id, 40, new Date(now.getTime() - 30 * HOUR));
    await addForecast(fresh.id, u.id, 60, new Date(now.getTime() - 30 * HOUR));
    await db.insert(schema.aggregateSnapshots).values([
      { questionId: stale.id, mean: 0.4, forecasterCount: 1, createdAt: new Date(now.getTime() - 25 * HOUR) },
      { questionId: fresh.id, mean: 0.6, forecasterCount: 1, createdAt: new Date(now.getTime() - 2 * HOUR) },
    ]);
    await jobs.takeDailySnapshots(now);
    expect(await snaps(stale.id)).toHaveLength(2);
    expect(await snaps(fresh.id)).toHaveLength(1);
    expect(await snaps(empty.id)).toHaveLength(0);
  });
});

describe("pruneOldRows", () => {
  it("api_usage 90일, login_attempts 30일 초과만 삭제", async () => {
    const now = new Date();
    const [key] = await db.insert(schema.apiKeys).values({ orgName: "t1-prune", keyHash: `t1-${Math.random()}` }).returning();
    extraApiKeys.push(key.id); // cascade 로 api_usage 도 정리
    await db.insert(schema.apiUsage).values([
      { apiKeyId: key.id, path: "/old", status: 200, createdAt: new Date(now.getTime() - 91 * DAY) },
      { apiKeyId: key.id, path: "/new", status: 200, createdAt: new Date(now.getTime() - 89 * DAY) },
    ]);
    const email = `t1-prune-${Math.random()}@example.test`;
    const att = await db.insert(schema.loginAttempts).values([
      { email, success: false, createdAt: new Date(now.getTime() - 31 * DAY) },
      { email, success: false, createdAt: new Date(now.getTime() - 29 * DAY) },
    ]).returning();
    extraAttempts.push(...att.map((a) => a.id));
    await jobs.pruneOldRows(now);
    const usage = await db.select().from(schema.apiUsage).where(eq(schema.apiUsage.apiKeyId, key.id));
    expect(usage.map((r) => r.path)).toEqual(["/new"]);
    const left = await db.select().from(schema.loginAttempts).where(eq(schema.loginAttempts.email, email));
    expect(left).toHaveLength(1);
  });
});

describe("runTick", () => {
  it("작업별 job_runs 기록, 한 작업 실패가 다음을 막지 않음", async () => {
    abuse.fail = true;
    const before = new Date();
    const r = await jobs.runTick(new Date());
    abuse.fail = false;
    expect(r.skipped).toBe(false);
    if (r.skipped) return;
    expect(r.jobs.map((j) => j.job)).toEqual(["close_expired_questions", "daily_snapshots", "abuse_scan", "weekly_league_close", "league_membership", "prune_old_rows", "host_rights", "host_xp", "guardian_expire"]);
    expect(r.jobs.find((j) => j.job === "abuse_scan")).toMatchObject({ ok: false, details: { error: "scan boom" } });
    expect(r.jobs.find((j) => j.job === "prune_old_rows")!.ok).toBe(true);
    const rows = (await db.select().from(schema.jobRuns)).filter((x) => x.startedAt >= new Date(before.getTime() - 1000));
    jobRunIds.push(...rows.map((x) => x.id));
    expect(rows.filter((x) => x.job === "abuse_scan" && !x.ok).length).toBeGreaterThanOrEqual(1);
    expect(rows.every((x) => x.finishedAt)).toBe(true);
  });

  it("이미 실행 중이면 skipped", async () => {
    let release!: () => void;
    const gate = new Promise<void>((res) => { release = res; });
    let entered!: () => void;
    const inside = new Promise<void>((res) => { entered = res; });
    const holder = db.transaction(async (tx) => {
      await tx.execute(`select pg_advisory_xact_lock(7240001)` as never);
      entered();
      await gate;
    });
    await inside;
    const r = await jobs.runTick(new Date());
    release();
    await holder;
    expect(r).toEqual({ skipped: true });
  });
});

describe("실효 상태 (마감 지났지만 아직 open)", () => {
  it("진행 중 목록에서 빠지고 closed 목록에 나오며 status 는 closed", async () => {
    const q = await makeQuestion({ closeAt: new Date(Date.now() - HOUR) });
    const open = await queries.listQuestions({ status: "open", limit: 200 });
    expect(open.find((x) => x.id === q.id)).toBeUndefined();
    const closed = await queries.listQuestions({ status: "closed", limit: 200 });
    expect(closed.find((x) => x.id === q.id)?.status).toBe("closed");
    const all = await queries.listQuestions({ limit: 200 });
    expect(all.find((x) => x.id === q.id)?.status).toBe("closed");
    expect((await queries.getQuestionBySlug(q.slug))?.status).toBe("closed");
    const live = await makeQuestion();
    expect((await queries.listQuestions({ status: "open", limit: 200 })).find((x) => x.id === live.id)?.status).toBe("open");
  });
});
