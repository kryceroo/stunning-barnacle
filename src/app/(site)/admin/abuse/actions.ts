"use server";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth/session";
import { isUuid } from "@/lib/admin/datetime";
import { banUser, runAbuseScan, setFlagStatus, unbanUser } from "@/lib/admin/abuse";
import type { ActionState } from "../state";

export async function scanAction(): Promise<ActionState> {
  await requireAdmin();
  const r = await runAbuseScan();
  revalidatePath("/admin/abuse"); revalidatePath("/admin");
  return { message: `스캔 완료: 새 플래그 ${r.created}건 (이미 열려 있어 건너뜀 ${r.skippedDuplicates}건)` };
}

export async function flagStatusAction(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = String(fd.get("id") ?? "");
  const status = String(fd.get("status") ?? "");
  if (!isUuid(id) || !["open", "dismissed", "confirmed"].includes(status)) return { error: "잘못된 요청입니다" };
  await setFlagStatus(id, status as "open" | "dismissed" | "confirmed");
  revalidatePath("/admin/abuse"); revalidatePath("/admin");
  return { message: "상태를 변경했습니다" };
}

export async function banAction(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const userId = String(fd.get("userId") ?? "");
  if (!isUuid(userId)) return { error: "잘못된 요청입니다" };
  const r = fd.get("unban") ? (await unbanUser(userId), { ok: true as const }) : await banUser(userId);
  revalidatePath("/admin/abuse");
  return r.ok ? { message: fd.get("unban") ? "차단을 해제했습니다" : "차단했습니다" } : { error: r.message };
}
