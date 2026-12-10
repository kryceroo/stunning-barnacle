"use server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth/session";
import { getQuestionBySlug } from "@/lib/questions/queries";
import { submitForecast } from "@/lib/forecasts/service";
import { submitDispute } from "@/lib/admin/disputes";
import { reportQuestion, type ReportReason } from "@/lib/hosting";

export type FormState = { ok?: boolean; error?: string } | undefined;

export async function submitForecastAction(slug: string, _: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const question = await getQuestionBySlug(slug);
  if (!question) return { error: "질문을 찾을 수 없습니다." };

  const probability = Number(fd.get("probability"));
  if (!Number.isInteger(probability) || probability < 1 || probability > 99)
    return { error: "확률은 1~99 사이의 정수로 입력하세요." };
  const rationale = String(fd.get("rationale") ?? "").trim();
  if (rationale.length > 280) return { error: "근거는 280자 이내로 입력하세요." };

  const res = await submitForecast({
    userId: user.id, questionId: question.id, probability, rationale: rationale || undefined,
  });
  if (!res.ok) return { error: res.message };
  revalidatePath(`/questions/${slug}`);
  revalidatePath("/");
  return { ok: true };
}

export async function submitDisputeAction(slug: string, _: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const question = await getQuestionBySlug(slug);
  if (!question) return { error: "질문을 찾을 수 없습니다." };
  const body = String(fd.get("body") ?? "").trim();
  if (body.length < 10 || body.length > 1000) return { error: "이의제기 내용은 10~1000자로 작성하세요." };
  const res = await submitDispute({ userId: user.id, questionId: question.id, body });
  if (!res.ok) return { error: res.message };
  revalidatePath(`/questions/${slug}`);
  return { ok: true };
}

const REASONS: ReportReason[] = ["defamation", "election", "illegal", "misleading", "other"];

export async function reportQuestionAction(slug: string, _: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const question = await getQuestionBySlug(slug);
  if (!question) return { error: "질문을 찾을 수 없습니다." };
  const reason = String(fd.get("reason") ?? "") as ReportReason;
  if (!REASONS.includes(reason)) return { error: "신고 사유를 선택하세요." };
  const detail = String(fd.get("detail") ?? "").trim();
  if (detail.length > 300) return { error: "상세 내용은 300자 이내로 입력하세요." };
  const res = await reportQuestion(user.id, question.id, reason, detail);
  if (!res.ok) return { error: res.error };
  return { ok: true };
}
