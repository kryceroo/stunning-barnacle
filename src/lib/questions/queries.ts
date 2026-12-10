/** [계약] 질문 조회 — 담당: 팀원1 */
import { and, asc, desc, eq, inArray, isNull, lte, ne } from "drizzle-orm";
import { effectiveStatus, effectiveStatusCondition } from "./status";
import { db } from "@/db";
import { aggregateSnapshots, questions } from "@/db/schema";
import type { Category, Question, QuestionStatus } from "@/db/schema";
import type { AggregateNow } from "@/lib/scoring";

export type QuestionListItem = Pick<Question,
  "id" | "slug" | "title" | "category" | "status" | "closeAt" | "resolveBy" | "outcome"> & {
  aggregate: AggregateNow | null;
  /** 24시간 전 대비 평균 확률 변화 (0~1 차이), 없으면 null */
  change24h: number | null;
};

const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

/**
 * 질문 목록 (draft 는 status 필터에 포함해도 제외, 임시 비공개 hiddenAt 질문도 제외).
 * status 필터·반환 status 는 실효 상태(open 이지만 closeAt 이 지났으면 closed)를 따른다.
 * 정렬: 진행 중(open)만 조회하면 마감 임박 순, 그 외는 마감 최신 순. limit 기본 50, 최대 200.
 * 집계는 질문 id 전체에 대해 쿼리 2번(최신 스냅샷, 24시간 전 이하 최신 스냅샷)으로 한 번에 가져온다.
 * change24h = 최신 평균 - "24시간 전 시점 이전의 가장 최근 스냅샷" 평균. 그런 스냅샷이 없으면 null.
 */
export async function listQuestions(opts: {
  status?: QuestionStatus | QuestionStatus[]; category?: Category; limit?: number; offset?: number;
}): Promise<QuestionListItem[]> {
  const statuses = opts.status === undefined ? undefined : Array.isArray(opts.status) ? opts.status : [opts.status];
  const now = new Date();
  const conds = [ne(questions.status, "draft"), isNull(questions.hiddenAt)];
  if (statuses) {
    const visible = statuses.filter((s) => s !== "draft");
    if (visible.length === 0) return [];
    conds.push(effectiveStatusCondition(visible, now)!);
  }
  if (opts.category) conds.push(eq(questions.category, opts.category));

  const openOnly = statuses !== undefined && statuses.length > 0 && statuses.every((s) => s === "open");
  const limit = Math.min(Math.max(Math.trunc(opts.limit ?? DEFAULT_LIMIT), 1), MAX_LIMIT);
  const offset = Math.max(Math.trunc(opts.offset ?? 0), 0);

  const rows = await db
    .select({
      id: questions.id, slug: questions.slug, title: questions.title, category: questions.category,
      status: questions.status, closeAt: questions.closeAt, resolveBy: questions.resolveBy, outcome: questions.outcome,
    })
    .from(questions)
    .where(and(...conds))
    .orderBy(openOnly ? asc(questions.closeAt) : desc(questions.closeAt), asc(questions.id))
    .limit(limit)
    .offset(offset);
  if (rows.length === 0) return [];

  const ids = rows.map((r) => r.id);
  const cutoff = new Date(now.getTime() - DAY_MS);
  const [latest, past] = await Promise.all([
    db.selectDistinctOn([aggregateSnapshots.questionId])
      .from(aggregateSnapshots)
      .where(inArray(aggregateSnapshots.questionId, ids))
      .orderBy(aggregateSnapshots.questionId, desc(aggregateSnapshots.createdAt), desc(aggregateSnapshots.id)),
    db.selectDistinctOn([aggregateSnapshots.questionId])
      .from(aggregateSnapshots)
      .where(and(inArray(aggregateSnapshots.questionId, ids), lte(aggregateSnapshots.createdAt, cutoff)))
      .orderBy(aggregateSnapshots.questionId, desc(aggregateSnapshots.createdAt), desc(aggregateSnapshots.id)),
  ]);
  const latestBy = new Map(latest.map((s) => [s.questionId, s]));
  const pastBy = new Map(past.map((s) => [s.questionId, s]));

  return rows.map((r) => {
    const l = latestBy.get(r.id);
    const p = pastBy.get(r.id);
    return {
      ...r,
      status: effectiveStatus(r.status, r.closeAt, now),
      aggregate: l
        ? { mean: l.mean, elite: l.elite, forecasterCount: l.forecasterCount, updatedAt: l.createdAt }
        : null,
      change24h: l && p ? l.mean - p.mean : null,
    };
  });
}

/** 공개 조회: draft 와 임시 비공개(hiddenAt) 질문은 반환하지 않음 (관리자 화면은 팀원3이 별도 조회) */
export async function getQuestionBySlug(slug: string): Promise<Question | null> {
  const [q] = await db
    .select()
    .from(questions)
    .where(and(eq(questions.slug, slug), ne(questions.status, "draft"), isNull(questions.hiddenAt)))
    .limit(1);
  return q ? { ...q, status: effectiveStatus(q.status, q.closeAt) } : null;
}

/**
 * 질문 상세 페이지용 조회 (보는 사람 기준).
 * - 공개 질문(draft 아님, hiddenAt 없음): 모두
 * - 관리자: draft·비공개 포함 모두
 * - 출제자 본인: 자기 draft(심사 대기) 질문만 (다른 출제자의 draft 는 볼 수 없다)
 */
export async function getQuestionForViewer(
  slug: string, viewer: { id: string; role: string } | null,
): Promise<Question | null> {
  const pub = await getQuestionBySlug(slug);
  if (pub) return pub;
  if (!viewer) return null;
  const [q] = await db.select().from(questions).where(eq(questions.slug, slug)).limit(1);
  if (!q) return null;
  const allowed = viewer.role === "admin" || (q.origin === "user" && q.createdBy === viewer.id && q.status === "draft" && q.hiddenAt === null);
  return allowed ? { ...q, status: effectiveStatus(q.status, q.closeAt) } : null;
}
