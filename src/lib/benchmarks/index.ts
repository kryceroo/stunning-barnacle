/** [계약] 외부 비교 확률 — 담당: 팀원3. 정확도 비교표(팀원4)가 getClosingBenchmarks 호출 */
import { asc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { benchmarks, questions, type Benchmark } from "@/db/schema";
import { validateBenchmarkInput } from "./pure";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** probability 는 0~1. url 은 http(s)만 */
export async function addBenchmark(input: {
  questionId: string; source: string; probability: number; observedAt: Date; url?: string; note?: string; createdBy: string;
}): Promise<{ ok: true; id: string } | { ok: false; message: string }> {
  const err = validateBenchmarkInput(input);
  if (err) return { ok: false, message: err };
  if (!UUID.test(input.questionId)) return { ok: false, message: "질문을 찾을 수 없습니다" };
  const [q] = await db.select({ id: questions.id }).from(questions).where(eq(questions.id, input.questionId)).limit(1);
  if (!q) return { ok: false, message: "질문을 찾을 수 없습니다" };
  const [row] = await db.insert(benchmarks).values({
    questionId: input.questionId, source: input.source.trim(), probability: input.probability,
    observedAt: input.observedAt, url: input.url?.trim() || null, note: input.note?.trim() || null, createdBy: input.createdBy,
  }).returning({ id: benchmarks.id });
  return { ok: true, id: row.id };
}

export async function deleteBenchmark(id: string): Promise<void> {
  if (!UUID.test(id)) return;
  await db.delete(benchmarks).where(eq(benchmarks.id, id));
}

/** 질문의 비교 확률, 관측 시각 오름차순 */
export async function listBenchmarks(questionId: string): Promise<Benchmark[]> {
  if (!UUID.test(questionId)) return [];
  return db.select().from(benchmarks).where(eq(benchmarks.questionId, questionId)).orderBy(asc(benchmarks.observedAt), asc(benchmarks.createdAt));
}

/** 각 (질문, 출처)별로 해당 질문 closeAt 이전 마지막 관측값 — 한 쿼리 (DISTINCT ON) */
export async function getClosingBenchmarks(questionIds: string[]): Promise<
  { questionId: string; source: string; probability: number; observedAt: Date }[]
> {
  const ids = questionIds.filter((i) => UUID.test(i));
  if (ids.length === 0) return [];
  return db.selectDistinctOn([benchmarks.questionId, benchmarks.source], {
    questionId: benchmarks.questionId, source: benchmarks.source,
    probability: benchmarks.probability, observedAt: benchmarks.observedAt,
  }).from(benchmarks).innerJoin(questions, eq(questions.id, benchmarks.questionId))
    .where(sql`${inArray(benchmarks.questionId, ids)} and ${benchmarks.observedAt} <= ${questions.closeAt}`)
    .orderBy(benchmarks.questionId, benchmarks.source, sql`${benchmarks.observedAt} desc`, sql`${benchmarks.createdAt} desc`);
}
