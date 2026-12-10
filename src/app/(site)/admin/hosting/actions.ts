"use server";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth/session";
import { isUuid, parseKstLocal } from "@/lib/admin/datetime";
import {
  approveSubmission, findUserByEmailOrName, grantHostRights, handleReport, reinstateHostRights,
  rejectSubmission, restoreQuestion, suspendHostRights,
} from "@/lib/admin/hosting";
import { isReportAction } from "@/lib/admin/hosting-logic";
import type { ActionState } from "../state";

const refresh = () => { revalidatePath("/admin/hosting"); revalidatePath("/admin"); revalidatePath("/admin/questions"); };
const str = (fd: FormData, k: string) => String(fd.get(k) ?? "");

export async function approveAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const id = str(fd, "id");
  if (!isUuid(id)) return { error: "잘못된 요청입니다" };
  const raw = str(fd, "openAt").trim();
  const openAt = raw ? parseKstLocal(raw) : null;
  if (raw && !openAt) return { error: "공개 시각 형식이 올바르지 않습니다" };
  const r = await approveSubmission(admin.id, id, { openAtOverride: openAt });
  refresh();
  return r.ok ? { message: "승인하여 공개했습니다" } : { error: r.message, issues: r.issues };
}

export async function rejectAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const id = str(fd, "id");
  if (!isUuid(id)) return { error: "잘못된 요청입니다" };
  const r = await rejectSubmission(admin.id, id, str(fd, "note"));
  refresh();
  return r.ok ? { message: "반려했습니다 (질문은 비공개 초안으로 남습니다)" } : { error: r.message };
}

export async function grantAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const u = await findUserByEmailOrName(str(fd, "who"));
  if (!u) return { error: "이메일 또는 닉네임이 정확히 일치하는 사용자가 없습니다" };
  const r = await grantHostRights(admin.id, u.id);
  refresh();
  return r.ok ? { message: `${u.displayName} 님에게 출제권을 부여했습니다` } : { error: r.message };
}

export async function suspendAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const userId = str(fd, "userId");
  if (!isUuid(userId)) return { error: "잘못된 요청입니다" };
  const r = await suspendHostRights(admin.id, userId, str(fd, "reason"));
  refresh();
  return r.ok ? { message: "출제권을 정지했습니다" } : { error: r.message };
}

export async function reinstateAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const userId = str(fd, "userId");
  if (!isUuid(userId)) return { error: "잘못된 요청입니다" };
  const r = await reinstateHostRights(admin.id, userId);
  refresh();
  return r.ok ? { message: "정지를 해제했습니다" } : { error: r.message };
}

export async function reportAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const questionId = str(fd, "questionId");
  const action = str(fd, "action");
  if (!isUuid(questionId) || !isReportAction(action)) return { error: "잘못된 요청입니다" };
  const r = await handleReport(admin.id, questionId, action, str(fd, "note"));
  refresh();
  return r.ok ? { message: "처리했습니다" } : { error: r.message };
}

export async function restoreAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const questionId = str(fd, "questionId");
  if (!isUuid(questionId)) return { error: "잘못된 요청입니다" };
  const r = await restoreQuestion(admin.id, questionId);
  refresh();
  return r.ok ? { message: "복구했습니다 (열린 신고는 기각 처리)" } : { error: r.message };
}
