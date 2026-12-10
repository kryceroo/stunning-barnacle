"use server";
import { revalidatePath } from "next/cache";
import { CATEGORY_LABELS } from "@/db/schema";
import { requireUser } from "@/lib/auth/session";
import { parseKstLocal } from "@/lib/admin/datetime";
import { submitHostedQuestion, withdrawSubmission } from "@/lib/hosting";
import type { ActionState } from "../admin/state";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const errs = (messages: string[]): ActionState => ({
  issues: messages.map((message) => ({ code: "banned_term" as const, message, match: "" })),
});

export async function submitHostQuestionAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const category = str(fd, "category");
  const openAt = parseKstLocal(str(fd, "openAt"));
  const closeAt = parseKstLocal(str(fd, "closeAt"));
  const resolveBy = parseKstLocal(str(fd, "resolveBy"));
  const problems: string[] = [];
  if (!(category in CATEGORY_LABELS)) problems.push("분야를 선택하세요");
  if (!openAt || !closeAt || !resolveBy) problems.push("공개·마감·판정 예정 일시를 모두 입력하세요");
  if (problems.length || !openAt || !closeAt || !resolveBy) return errs(problems);

  const r = await submitHostedQuestion(user.id, {
    title: str(fd, "title"), description: str(fd, "description"), category,
    resolutionCriteria: str(fd, "resolutionCriteria"), resolutionSource: str(fd, "resolutionSource"),
    openAt, closeAt, resolveBy,
  });
  if (!r.ok) return errs(r.errors);
  revalidatePath("/host");
  return { message: "제출했습니다. 운영팀 심사 후 승인되면 공개됩니다." };
}

export async function withdrawAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const r = await withdrawSubmission(user.id, str(fd, "submissionId"));
  if (!r.ok) return { error: r.error };
  revalidatePath("/host");
  return { message: "철회했습니다." };
}
