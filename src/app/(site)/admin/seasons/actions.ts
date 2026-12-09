"use server";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth/session";
import { isUuid, parseKstLocal } from "@/lib/admin/datetime";
import { computeSeasonAwards, createSeason, markAwardStatus } from "@/lib/admin/awards";
import { parsePrizeTable } from "@/lib/admin/awards-logic";
import type { ActionState } from "../state";

export async function createSeasonAction(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const startsAt = parseKstLocal(String(fd.get("startsAt") ?? ""));
  const endsAt = parseKstLocal(String(fd.get("endsAt") ?? ""));
  if (!startsAt || !endsAt) return { error: "시작·종료 일시를 입력하세요" };
  const budget = Number(String(fd.get("prizeBudgetKrw") ?? "0").replace(/[,_\s]/g, ""));
  const r = await createSeason({
    name: String(fd.get("name") ?? ""), startsAt, endsAt, prizeBudgetKrw: budget,
    sponsor: String(fd.get("sponsor") ?? "") || null,
  });
  revalidatePath("/admin/seasons");
  return r.ok ? { message: "시즌을 만들었습니다" } : { error: r.message };
}

export async function computeAwardsAction(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const seasonId = String(fd.get("seasonId") ?? "");
  if (!isUuid(seasonId)) return { error: "잘못된 요청입니다" };
  const table = parsePrizeTable(String(fd.get("prizeTable") ?? ""));
  if (!table) return { error: "상금표를 '100000, 50000, 30000' 처럼 순위순 원 단위로 입력하세요" };
  const r = await computeSeasonAwards(seasonId, table);
  revalidatePath("/admin/seasons");
  return r.ok ? { message: `경품 산정 완료: ${r.created}명 (제외 대상 ${r.skippedExcluded}명)` } : { error: r.message };
}

export async function markAwardAction(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = String(fd.get("id") ?? "");
  const status = String(fd.get("status") ?? "");
  if (!isUuid(id) || !["pending", "verified", "paid", "void"].includes(status)) return { error: "잘못된 요청입니다" };
  const r = await markAwardStatus(id, status as "pending" | "verified" | "paid" | "void");
  revalidatePath("/admin/seasons");
  return r.ok ? { message: "상태를 변경했습니다" } : { error: r.message };
}
