import "server-only";
import { and, desc, eq, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { questions, type Category, type Question, type QuestionStatus } from "@/db/schema";
import { checkQuestionCompliance, type ComplianceIssue } from "@/lib/compliance";
import { recordAggregateSnapshot, scoreResolvedQuestion } from "@/lib/scoring";
import {
  baseSlug, canApply, canEditStatus, slugCandidate, validateDates, validateQuestionFields,
} from "./questions-logic";

export type QuestionInput = {
  title: string; description: string; category: Category;
  resolutionCriteria: string; resolutionSource: string;
  openAt: Date; closeAt: Date; resolveBy: Date;
};
export type AdminResult<T extends object = object> =
  | ({ ok: true } & T)
  | { ok: false; message: string; issues?: ComplianceIssue[] };

const fail = (message: string, issues?: ComplianceIssue[]): { ok: false; message: string; issues?: ComplianceIssue[] } =>
  ({ ok: false, message, issues });

function checkInput(q: QuestionInput): AdminResult {
  const errs = validateQuestionFields(q);
  const dateErr = validateDates(q);
  if (dateErr) errs.push(dateErr);
  if (errs.length) return fail(errs.join(" / "));
  const c = checkQuestionCompliance({
    title: q.title, description: q.description, resolutionCriteria: q.resolutionCriteria,
  });
  if (!c.ok) return fail("준법 검사를 통과하지 못했습니다. 아래 이슈를 수정하세요.", c.issues);
  return { ok: true };
}

async function uniqueSlug(title: string): Promise<string> {
  const base = baseSlug(title);
  for (let i = 0; i < 12; i++) {
    const cand = slugCandidate(base, i);
    const hit = await db.select({ id: questions.id }).from(questions).where(eq(questions.slug, cand)).limit(1);
    if (!hit.length) return cand;
  }
  return `q-${crypto.randomUUID().slice(0, 8)}`;
}

export async function getQuestion(id: string): Promise<Question | null> {
  const [q] = await db.select().from(questions).where(eq(questions.id, id)).limit(1);
  return q ?? null;
}

export async function listQuestions(status?: QuestionStatus): Promise<Question[]> {
  return db.select().from(questions)
    .where(status ? eq(questions.status, status) : undefined)
    .orderBy(desc(questions.createdAt)).limit(300);
}

/** 판정 예정일(resolveBy)이 지났는데 아직 판정되지 않은 질문 */
export async function listPendingResolutions(): Promise<Question[]> {
  return db.select().from(questions)
    .where(and(sql`${questions.status} in ('open','closed')`, lt(questions.resolveBy, new Date())))
    .orderBy(questions.resolveBy);
}

export async function createQuestion(input: QuestionInput, adminId: string): Promise<AdminResult<{ id: string; slug: string }>> {
  const v = checkInput(input);
  if (!v.ok) return v;
  for (let attempt = 0; attempt < 3; attempt++) {
    const slug = await uniqueSlug(input.title);
    try {
      const [row] = await db.insert(questions).values({
        slug, title: input.title.trim(), description: input.description.trim(),
        category: input.category, resolutionCriteria: input.resolutionCriteria.trim(),
        resolutionSource: input.resolutionSource.trim(), status: "draft",
        openAt: input.openAt, closeAt: input.closeAt, resolveBy: input.resolveBy, createdBy: adminId,
      }).returning({ id: questions.id, slug: questions.slug });
      return { ok: true, ...row };
    } catch (e) {
      // slug 유니크 경합이면 재시도
      if (!String((e as { message?: string })?.message ?? e).includes("questions_slug_unique")) throw e;
    }
  }
  return fail("슬러그를 만들지 못했습니다. 다시 시도하세요");
}

/** draft·open 만 수정 가능 (판정 이후 수정 불가) */
export async function updateQuestion(id: string, input: QuestionInput): Promise<AdminResult> {
  const q = await getQuestion(id);
  if (!q) return fail("질문을 찾을 수 없습니다");
  if (!canEditStatus(q.status)) return fail("초안·진행 중 질문만 수정할 수 있습니다 (마감·판정 후에는 수정 불가)");
  const v = checkInput(input);
  if (!v.ok) return v;
  await db.update(questions).set({
    title: input.title.trim(), description: input.description.trim(), category: input.category,
    resolutionCriteria: input.resolutionCriteria.trim(), resolutionSource: input.resolutionSource.trim(),
    openAt: input.openAt, closeAt: input.closeAt, resolveBy: input.resolveBy,
  }).where(and(eq(questions.id, id), eq(questions.status, q.status)));
  return { ok: true };
}

/** draft → open. 공개 전에 준법·날짜를 다시 검사 */
export async function publishQuestion(id: string): Promise<AdminResult> {
  const q = await getQuestion(id);
  if (!q) return fail("질문을 찾을 수 없습니다");
  if (!canApply("publish", q.status)) return fail("초안 상태의 질문만 공개할 수 있습니다");
  const v = checkInput(q);
  if (!v.ok) return v;
  if (q.closeAt.getTime() <= Date.now()) return fail("예측 마감 시각이 이미 지났습니다. 날짜를 수정하세요");
  await db.update(questions).set({ status: "open" }).where(and(eq(questions.id, id), eq(questions.status, "draft")));
  return { ok: true };
}

/** open → closed. 마감 시각이 미래면 지금으로 당겨 이후 예측이 시간가중에 포함되지 않게 한다 */
export async function closeQuestion(id: string): Promise<AdminResult> {
  const q = await getQuestion(id);
  if (!q) return fail("질문을 찾을 수 없습니다");
  if (!canApply("close", q.status)) return fail("진행 중인 질문만 마감할 수 있습니다");
  const now = new Date();
  const closeAt = q.closeAt.getTime() > now.getTime() ? now : q.closeAt;
  await db.update(questions).set({ status: "closed", closeAt }).where(and(eq(questions.id, id), eq(questions.status, "open")));
  return { ok: true };
}

/** 판정: 결과 기록 후 채점·집계 스냅샷 */
export async function resolveQuestion(id: string, outcome: boolean, note: string): Promise<AdminResult> {
  const q = await getQuestion(id);
  if (!q) return fail("질문을 찾을 수 없습니다");
  if (!canApply("resolve", q.status)) return fail("진행 중·마감된 질문만 판정할 수 있습니다");
  if (q.status === "open" && q.closeAt.getTime() > Date.now()) return fail("먼저 예측을 마감하세요");
  if (note.trim().length < 2) return fail("판정 근거 메모를 입력하세요");
  const upd = await db.update(questions).set({
    status: "resolved", outcome, resolvedAt: new Date(), resolutionNote: note.trim(),
  }).where(and(eq(questions.id, id), sql`${questions.status} in ('open','closed')`)).returning({ id: questions.id });
  if (!upd.length) return fail("다른 곳에서 이미 상태가 바뀌었습니다");
  return rescore(id);
}

/** 무효 처리: 점수 삭제 */
export async function annulQuestion(id: string, note: string): Promise<AdminResult> {
  const q = await getQuestion(id);
  if (!q) return fail("질문을 찾을 수 없습니다");
  if (!canApply("annul", q.status)) return fail("이미 무효 처리된 질문입니다");
  if (note.trim().length < 2) return fail("무효 사유를 입력하세요");
  await db.update(questions).set({
    status: "annulled", outcome: null, resolutionNote: note.trim(),
    resolvedAt: q.resolvedAt ?? new Date(),
  }).where(eq(questions.id, id));
  return rescore(id);
}

/** 이의제기 수용 등으로 판정 결과를 바꾸고 재채점 (resolvedAt 은 최초 판정 시각 유지) */
export async function reopenResolution(id: string, outcome: boolean, note: string): Promise<AdminResult> {
  const q = await getQuestion(id);
  if (!q) return fail("질문을 찾을 수 없습니다");
  if (!canApply("reopen", q.status)) return fail("판정된 질문만 결과를 변경할 수 있습니다");
  if (note.trim().length < 2) return fail("변경 사유를 입력하세요");
  const prev = q.outcome === null ? "" : q.outcome ? "YES" : "NO";
  const merged = `${note.trim()}\n(정정: 이전 판정 ${prev}, 기존 메모: ${q.resolutionNote ?? "-"})`;
  await db.update(questions).set({ outcome, resolutionNote: merged })
    .where(and(eq(questions.id, id), eq(questions.status, "resolved")));
  return rescore(id);
}

async function rescore(id: string): Promise<AdminResult> {
  try {
    await scoreResolvedQuestion(id);
    await recordAggregateSnapshot(id);
  } catch (e) {
    return fail(`상태는 저장됐으나 채점 중 오류가 발생했습니다. 다시 시도하세요: ${(e as Error).message}`);
  }
  return { ok: true };
}
