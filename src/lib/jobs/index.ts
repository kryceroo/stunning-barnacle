import { and, eq, gt, inArray, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import { aggregateSnapshots, apiUsage, forecasts, hostRights, jobRuns, loginAttempts, questions, users } from "@/db/schema";
import { recordAggregateSnapshot } from "@/lib/scoring";
import { runAbuseScan } from "@/lib/admin/abuse";
import { ensureLeagueMembershipForActiveUsers, runWeeklyLeagueClose } from "@/lib/gamification";
import { awardHostXp, ensureHostRights } from "@/lib/hosting";
import { expireAndPurgeConsents } from "@/lib/guardian";

const HOUR = 3600_000;
const DAY = 24 * HOUR;
export const SNAPSHOT_STALE_HOURS = 20;
export const API_USAGE_RETENTION_DAYS = 90;
export const LOGIN_ATTEMPTS_RETENTION_DAYS = 30;
/** pg_advisory_lock 키 (임의 고정 상수) */
const TICK_LOCK_KEY = 7_240_001;

/** open 이고 closeAt<=now 인 질문을 closed 로. 바뀐 질문마다 마감 시점 스냅샷 1회. 마감한 id 목록 반환 */
export async function closeExpiredQuestions(now: Date): Promise<string[]> {
  const rows = await db.update(questions).set({ status: "closed" })
    .where(and(eq(questions.status, "open"), lte(questions.closeAt, now)))
    .returning({ id: questions.id });
  const ids = rows.map((r) => r.id);
  for (const id of ids) await recordAggregateSnapshot(id);
  return ids;
}

/** open 질문 중 최근 20시간 안에 스냅샷이 없는 것만 스냅샷 (예측자 0명이면 recordAggregateSnapshot 이 저장하지 않음) */
export async function takeDailySnapshots(now: Date): Promise<{ checked: number; recorded: number }> {
  const since = new Date(now.getTime() - SNAPSHOT_STALE_HOURS * HOUR);
  const open = await db.select({ id: questions.id }).from(questions)
    .where(and(eq(questions.status, "open"), gt(questions.closeAt, now)));
  if (open.length === 0) return { checked: 0, recorded: 0 };
  const fresh = await db.selectDistinct({ id: aggregateSnapshots.questionId }).from(aggregateSnapshots)
    .where(and(inArray(aggregateSnapshots.questionId, open.map((o) => o.id)), gt(aggregateSnapshots.createdAt, since)));
  const freshIds = new Set(fresh.map((f) => f.id));
  let recorded = 0;
  for (const q of open) {
    if (freshIds.has(q.id)) continue;
    const agg = await recordAggregateSnapshot(q.id);
    if (agg.forecasterCount > 0) recorded++;
  }
  return { checked: open.length, recorded };
}

/** api_usage 90일, login_attempts 30일 초과 행 삭제 */
export async function pruneOldRows(now: Date): Promise<{ apiUsage: number; loginAttempts: number }> {
  const a = await db.delete(apiUsage)
    .where(lte(apiUsage.createdAt, new Date(now.getTime() - API_USAGE_RETENTION_DAYS * DAY)))
    .returning({ id: apiUsage.id });
  const l = await db.delete(loginAttempts)
    .where(lte(loginAttempts.createdAt, new Date(now.getTime() - LOGIN_ATTEMPTS_RETENTION_DAYS * DAY)))
    .returning({ id: loginAttempts.id });
  return { apiUsage: a.length, loginAttempts: l.length };
}

/** 최근 활동(예측 28일) 사용자 중 출제권이 없는 사람에게 자격 충족 시 자동 부여. 정지 사용자는 건드리지 않음 */
export async function ensureHostRightsForActiveUsers(now: Date): Promise<{ checked: number }> {
  const since = new Date(now.getTime() - 28 * DAY);
  const rows = await db.execute<{ id: string }>(sql`
    select u.id from ${users} u
    where u.banned = false
      and not exists (select 1 from ${hostRights} h where h.user_id = u.id)
      and exists (select 1 from ${forecasts} f where f.user_id = u.id and f.created_at >= ${since.toISOString()}::timestamptz)
    order by u.created_at, u.id
    limit 500`);
  let checked = 0;
  for (const r of rows) {
    try {
      await ensureHostRights(r.id, now);
    } catch (e) {
      console.error("ensureHostRights 실패", r.id, e);
    }
    checked++;
  }
  return { checked };
}

export type TickJobResult = { job: string; ok: boolean; details: Record<string, unknown> };
export type TickResult = { skipped: true } | { skipped: false; startedAt: string; jobs: TickJobResult[] };

async function runJob(job: string, fn: () => Promise<unknown>): Promise<TickJobResult> {
  const startedAt = new Date();
  let ok = true;
  let details: Record<string, unknown>;
  try {
    const r = await fn();
    details = r && typeof r === "object" && !Array.isArray(r) ? (r as Record<string, unknown>) : { result: r ?? null };
  } catch (e) {
    ok = false;
    details = { error: e instanceof Error ? e.message : String(e) };
  }
  try {
    await db.insert(jobRuns).values({ job, ok, details, startedAt, finishedAt: new Date() });
  } catch (e) {
    console.error("job_runs 기록 실패", job, e);
  }
  return { job, ok, details };
}

/** 정기 작업 일괄 실행. 한 작업의 실패가 다음 작업을 막지 않는다. 이미 실행 중이면 {skipped:true} */
export async function runTick(now: Date = new Date()): Promise<TickResult> {
  return db.transaction(async (tx) => {
    const res = await tx.execute<{ locked: boolean }>(sql`select pg_try_advisory_xact_lock(${TICK_LOCK_KEY}) as locked`);
    if (!res[0]?.locked) return { skipped: true as const };
    const jobs: TickJobResult[] = [];
    jobs.push(await runJob("close_expired_questions", async () => ({ closedIds: await closeExpiredQuestions(now) })));
    jobs.push(await runJob("daily_snapshots", () => takeDailySnapshots(now)));
    jobs.push(await runJob("abuse_scan", () => runAbuseScan()));
    jobs.push(await runJob("weekly_league_close", () => runWeeklyLeagueClose(now)));
    jobs.push(await runJob("league_membership", () => ensureLeagueMembershipForActiveUsers(now)));
    jobs.push(await runJob("prune_old_rows", () => pruneOldRows(now)));
    jobs.push(await runJob("host_rights", () => ensureHostRightsForActiveUsers(now)));
    jobs.push(await runJob("host_xp", () => awardHostXp(now)));
    jobs.push(await runJob("guardian_expire", () => expireAndPurgeConsents(now)));
    return { skipped: false as const, startedAt: now.toISOString(), jobs };
  });
}
