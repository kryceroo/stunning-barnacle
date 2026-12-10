/** v1 전용 조회 — draft 와 임시 비공개(hiddenAt) 질문은 어떤 경우에도 포함하지 않는다 */
import { and, asc, desc, eq, gte, inArray, isNull, lte, ne, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { aggregateSnapshots, questions, type Category, type QuestionStatus } from "@/db/schema";
import { brierOf, type ExportRow } from "./csv";

export type V1QuestionRow = {
  slug: string; title: string; category: Category; status: QuestionStatus;
  openAt: Date; closeAt: Date; resolveBy: Date; outcome: boolean | null; resolvedAt: Date | null;
  aggregate: { mean: number; elite: number | null; forecasterCount: number; updatedAt: Date } | null;
};

export async function listV1Questions(opts: {
  status?: QuestionStatus; category?: Category; updatedSince?: Date; limit: number; offset: number;
}): Promise<V1QuestionRow[]> {
  const conds: SQL[] = [ne(questions.status, "draft"), isNull(questions.hiddenAt)];
  if (opts.status) conds.push(eq(questions.status, opts.status));
  if (opts.category) conds.push(eq(questions.category, opts.category));
  if (opts.updatedSince) {
    const since = opts.updatedSince;
    conds.push(or(
      gte(questions.resolvedAt, since),
      gte(questions.openAt, since),
      sql`exists (select 1 from ${aggregateSnapshots} s where s.question_id = ${questions.id} and s.created_at >= ${since})`,
    ) as SQL);
  }
  const rows = await db.select({
    id: questions.id, slug: questions.slug, title: questions.title, category: questions.category,
    status: questions.status, openAt: questions.openAt, closeAt: questions.closeAt, resolveBy: questions.resolveBy,
    outcome: questions.outcome, resolvedAt: questions.resolvedAt,
  }).from(questions).where(and(...conds)).orderBy(desc(questions.closeAt), asc(questions.id)).limit(opts.limit).offset(opts.offset);
  if (rows.length === 0) return [];
  const latest = await db.selectDistinctOn([aggregateSnapshots.questionId])
    .from(aggregateSnapshots)
    .where(inArray(aggregateSnapshots.questionId, rows.map((r) => r.id)))
    .orderBy(aggregateSnapshots.questionId, desc(aggregateSnapshots.createdAt), desc(aggregateSnapshots.id));
  const byQ = new Map(latest.map((s) => [s.questionId, s]));
  return rows.map(({ id, ...r }) => {
    const s = byQ.get(id);
    return { ...r, aggregate: s ? { mean: s.mean, elite: s.elite, forecasterCount: s.forecasterCount, updatedAt: s.createdAt } : null };
  });
}

export const EXPORT_MAX_ROWS = 20000;
const CHUNK = 500;

/** 판정 완료(resolved, outcome 있음) 질문을 resolved_at 오름차순으로 CHUNK 단위로 읽는 비동기 제너레이터. 마감 직전 집계 포함 */
export async function* streamResolvedExportRows(range: { from?: Date; to?: Date }): AsyncGenerator<ExportRow[]> {
  const conds: SQL[] = [eq(questions.status, "resolved"), isNull(questions.hiddenAt)];
  if (range.from) conds.push(gte(questions.resolvedAt, range.from));
  if (range.to) conds.push(lte(questions.resolvedAt, range.to));
  let emitted = 0;
  let offset = 0;
  while (emitted < EXPORT_MAX_ROWS) {
    const take = Math.min(CHUNK, EXPORT_MAX_ROWS - emitted);
    const qs = await db.select({
      id: questions.id, slug: questions.slug, title: questions.title, category: questions.category,
      closeAt: questions.closeAt, resolvedAt: questions.resolvedAt, outcome: questions.outcome,
    }).from(questions).where(and(...conds)).orderBy(asc(questions.resolvedAt), asc(questions.id)).limit(take).offset(offset);
    if (qs.length === 0) return;
    offset += qs.length;
    const withOutcome = qs.filter((q) => q.outcome !== null);
    const snaps = withOutcome.length === 0 ? [] : await db.selectDistinctOn([aggregateSnapshots.questionId], {
      questionId: aggregateSnapshots.questionId, mean: aggregateSnapshots.mean, elite: aggregateSnapshots.elite,
    }).from(aggregateSnapshots)
      .innerJoin(questions, eq(questions.id, aggregateSnapshots.questionId))
      .where(and(inArray(aggregateSnapshots.questionId, withOutcome.map((q) => q.id)), lte(aggregateSnapshots.createdAt, questions.closeAt)))
      .orderBy(aggregateSnapshots.questionId, desc(aggregateSnapshots.createdAt), desc(aggregateSnapshots.id));
    const snapBy = new Map(snaps.map((s) => [s.questionId, s]));
    const out: ExportRow[] = withOutcome.map((q) => {
      const s = snapBy.get(q.id);
      return {
        slug: q.slug, title: q.title, category: q.category, closeAt: q.closeAt, resolvedAt: q.resolvedAt,
        outcome: q.outcome as boolean, closingMean: s?.mean ?? null, closingElite: s?.elite ?? null,
      };
    });
    emitted += qs.length;
    yield out;
    if (qs.length < take) return;
  }
}

export { brierOf };
