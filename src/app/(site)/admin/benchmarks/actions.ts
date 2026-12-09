"use server";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth/session";
import { isUuid, parseKstLocal } from "@/lib/admin/datetime";
import { addBenchmark, deleteBenchmark } from "@/lib/benchmarks";
import type { ActionState } from "../state";

export async function addBenchmarkAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const questionId = String(fd.get("questionId") ?? "");
  if (!isUuid(questionId)) return { error: "잘못된 요청입니다" };
  const pct = Number(String(fd.get("percent") ?? "").trim());
  if (String(fd.get("percent") ?? "").trim() === "" || !Number.isFinite(pct)) return { error: "확률(%)을 숫자로 입력하세요" };
  const observedAt = parseKstLocal(String(fd.get("observedAt") ?? ""));
  if (!observedAt) return { error: "관측 시각을 입력하세요 (KST)" };
  const r = await addBenchmark({
    questionId, source: String(fd.get("source") ?? ""), probability: pct / 100, observedAt,
    url: String(fd.get("url") ?? "").trim() || undefined, note: String(fd.get("note") ?? "").trim() || undefined,
    createdBy: admin.id,
  });
  if (!r.ok) return { error: r.message };
  revalidatePath("/admin/benchmarks");
  return { message: "추가했습니다" };
}

export async function deleteBenchmarkAction(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = String(fd.get("id") ?? "");
  if (!isUuid(id)) return { error: "잘못된 요청입니다" };
  await deleteBenchmark(id);
  revalidatePath("/admin/benchmarks");
  return { message: "삭제했습니다" };
}
