import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { disputes, questions, users } from "@/db/schema";
import { checkUserText } from "@/lib/compliance";
import { disputeDeadline, isWithinDisputeWindow, validateDisputeBody } from "./disputes-logic";

/** [계약] 이의제기 — 담당: 팀원3. 사용자 제출 UI는 팀원2가 질문 상세에 붙임 */
export type SubmitDisputeResult = { ok: true } | { ok: false; message: string };

/** 이의제기 가능 여부 (UI 표시용) */
export async function canDispute(questionId: string, userId: string): Promise<{ allowed: boolean; reason?: string; deadline?: Date }> {
  const [q] = await db.select({ status: questions.status, resolvedAt: questions.resolvedAt })
    .from(questions).where(eq(questions.id, questionId)).limit(1);
  if (!q) return { allowed: false, reason: "질문을 찾을 수 없습니다" };
  if (q.status !== "resolved" || !q.resolvedAt) return { allowed: false, reason: "판정된 질문에만 이의제기할 수 있습니다" };
  const deadline = disputeDeadline(q.resolvedAt);
  if (!isWithinDisputeWindow(q.resolvedAt)) return { allowed: false, reason: "이의제기 기간(판정 후 48시간)이 지났습니다", deadline };
  const [u] = await db.select({ banned: users.banned }).from(users).where(eq(users.id, userId)).limit(1);
  if (!u || u.banned) return { allowed: false, reason: "이용이 제한된 계정입니다", deadline };
  const prior = await db.select({ id: disputes.id }).from(disputes)
    .where(and(eq(disputes.questionId, questionId), eq(disputes.userId, userId))).limit(1);
  if (prior.length) return { allowed: false, reason: "이미 이의제기를 제출했습니다 (질문당 1회)", deadline };
  return { allowed: true, deadline };
}

/** 판정(resolvedAt) 후 48시간 안, 1인 1회, 본문 10~1000자, checkUserText 통과 */
export async function submitDispute(input: { userId: string; questionId: string; body: string }): Promise<SubmitDisputeResult> {
  const bodyErr = validateDisputeBody(input.body);
  if (bodyErr) return { ok: false, message: bodyErr };
  const body = input.body.trim();
  const c = checkUserText(body);
  if (!c.ok) return { ok: false, message: c.issues[0]?.message ?? "허용되지 않는 표현이 포함되어 있습니다" };
  const can = await canDispute(input.questionId, input.userId);
  if (!can.allowed) return { ok: false, message: can.reason ?? "이의제기할 수 없습니다" };
  try {
    await db.insert(disputes).values({ questionId: input.questionId, userId: input.userId, body });
  } catch (e) {
    if (String((e as { message?: string })?.message ?? e).includes("disputes_one_per_user"))
      return { ok: false, message: "이미 이의제기를 제출했습니다 (질문당 1회)" };
    throw e;
  }
  return { ok: true };
}

export type DisputeRow = {
  id: string; questionId: string; questionTitle: string; questionOutcome: boolean | null;
  userId: string; displayName: string; body: string; status: "open" | "accepted" | "rejected";
  adminNote: string | null; createdAt: Date; handledAt: Date | null;
};

export async function listDisputes(status?: "open" | "accepted" | "rejected"): Promise<DisputeRow[]> {
  return db.select({
    id: disputes.id, questionId: disputes.questionId, questionTitle: questions.title,
    questionOutcome: questions.outcome, userId: disputes.userId, displayName: users.displayName,
    body: disputes.body, status: disputes.status, adminNote: disputes.adminNote,
    createdAt: disputes.createdAt, handledAt: disputes.handledAt,
  }).from(disputes)
    .innerJoin(questions, eq(questions.id, disputes.questionId))
    .innerJoin(users, eq(users.id, disputes.userId))
    .where(status ? eq(disputes.status, status) : undefined)
    .orderBy(desc(disputes.createdAt)).limit(300);
}

/** 수용(accept)해도 판정 결과는 자동으로 바뀌지 않는다 — 질문 상세에서 '결과 정정' 으로 처리 */
export async function handleDispute(
  id: string, decision: "accept" | "reject", adminNote: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const note = adminNote.trim();
  if (note.length < 2) return { ok: false, message: "처리 메모를 입력하세요" };
  if (note.length > 1000) return { ok: false, message: "처리 메모는 1000자 이하여야 합니다" };
  const upd = await db.update(disputes).set({
    status: decision === "accept" ? "accepted" : "rejected", adminNote: note, handledAt: new Date(),
  }).where(and(eq(disputes.id, id), eq(disputes.status, "open"))).returning({ id: disputes.id });
  if (!upd.length) return { ok: false, message: "이미 처리됐거나 존재하지 않는 이의제기입니다" };
  return { ok: true };
}
