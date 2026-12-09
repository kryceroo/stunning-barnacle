/**
 * DB 통합 테스트 공용 픽스처 (테스트 전용). 반드시 동적 import 로 불러올 것:
 * 로드 시점에 DATABASE_URL 을 테스트 DB 로 바꾼 뒤 @/db 를 불러온다.
 * 자기가 만든 행만 추적해서 삭제한다 (TRUNCATE 금지 — 다른 팀원과 DB 공유).
 */
import { randomUUID } from "node:crypto";
import { inArray } from "drizzle-orm";

process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? "postgres://forecast:forecast@localhost:5432/forecast_test";

const { db } = await import("@/db");
const schema = await import("@/db/schema");

export { db, schema };
export const HOUR = 3600_000;
export const DAY = 24 * HOUR;

const tag = randomUUID().slice(0, 8);
let seq = 0;
const created = { users: [] as string[], questions: [] as string[], seasons: [] as string[] };

export async function makeUser(opts: { banned?: boolean; displayName?: string } = {}) {
  const n = ++seq;
  const [u] = await db.insert(schema.users).values({
    email: `t1-${tag}-${n}@example.test`,
    passwordHash: "x",
    displayName: opts.displayName ?? `t1-${tag}-${n}`,
    banned: opts.banned ?? false,
  }).returning();
  created.users.push(u.id);
  return u;
}

export async function makeQuestion(opts: Partial<typeof schema.questions.$inferInsert> = {}) {
  const n = ++seq;
  const now = Date.now();
  const [q] = await db.insert(schema.questions).values({
    slug: `t1-${tag}-${n}`,
    title: `테스트 질문 ${n}`,
    category: "us_china",
    resolutionCriteria: "공식 발표",
    resolutionSource: "공식 발표",
    status: "open",
    openAt: new Date(now - DAY),
    closeAt: new Date(now + DAY),
    resolveBy: new Date(now + 2 * DAY),
    ...opts,
  }).returning();
  created.questions.push(q.id);
  return q;
}

export async function makeSeason(startsAt: Date, endsAt: Date) {
  const [s] = await db.insert(schema.seasons).values({
    name: `t1-${tag}-${++seq}`, startsAt, endsAt,
  }).returning();
  created.seasons.push(s.id);
  return s;
}

export async function addForecast(questionId: string, userId: string, probability: number, createdAt: Date) {
  await db.insert(schema.forecasts).values({ questionId, userId, probability, createdAt });
}

export async function cleanup() {
  // 질문·사용자 삭제 시 forecasts/question_scores/aggregate_snapshots 는 cascade
  if (created.questions.length) await db.delete(schema.questions).where(inArray(schema.questions.id, created.questions));
  if (created.seasons.length) await db.delete(schema.seasons).where(inArray(schema.seasons.id, created.seasons));
  if (created.users.length) await db.delete(schema.users).where(inArray(schema.users.id, created.users));
  created.users = []; created.questions = []; created.seasons = [];
}
