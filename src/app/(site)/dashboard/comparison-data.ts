import { and, asc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { db } from "@/db";
import { aggregateSnapshots, questions } from "@/db/schema";
import { getClosingBenchmarks } from "@/lib/benchmarks";
import { buildComparison, type ComparisonQuestion, type ComparisonReport } from "./comparison";

/** 판정 완료 질문 + 마감 직전 집계 + 외부 비교 확률을 읽어 비교 리포트 생성 */
export async function loadComparison(): Promise<ComparisonReport> {
  const resolved = await db
    .select({ id: questions.id, closeAt: questions.closeAt, outcome: questions.outcome })
    .from(questions)
    .where(and(eq(questions.status, "resolved"), isNotNull(questions.outcome), isNull(questions.hiddenAt)));
  if (resolved.length === 0) return buildComparison([], []);
  const ids = resolved.map((r) => r.id);
  const snaps = await db
    .select({ questionId: aggregateSnapshots.questionId, mean: aggregateSnapshots.mean, elite: aggregateSnapshots.elite, createdAt: aggregateSnapshots.createdAt })
    .from(aggregateSnapshots)
    .where(inArray(aggregateSnapshots.questionId, ids))
    .orderBy(asc(aggregateSnapshots.createdAt));
  const byQ = new Map<string, ComparisonQuestion["snapshots"]>();
  for (const s of snaps) {
    const arr = byQ.get(s.questionId) ?? [];
    arr.push({ mean: s.mean, elite: s.elite, createdAt: s.createdAt });
    byQ.set(s.questionId, arr);
  }
  const items: ComparisonQuestion[] = resolved.map((r) => ({
    questionId: r.id, closeAt: r.closeAt, outcome: r.outcome as boolean, snapshots: byQ.get(r.id) ?? [],
  }));
  const benchmarks = await getClosingBenchmarks(ids);
  return buildComparison(items, benchmarks);
}
