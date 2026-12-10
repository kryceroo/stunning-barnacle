"use server";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth/session";
import { isUuid } from "@/lib/admin/datetime";
import { setMembership } from "@/lib/admin/members";
import type { ActionState } from "../state";

export async function membershipAction(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const userId = String(fd.get("userId") ?? "");
  const target = String(fd.get("membership") ?? "");
  if (!isUuid(userId) || (target !== "free" && target !== "plus")) return { error: "잘못된 요청입니다" };
  const r = await setMembership(userId, target);
  revalidatePath("/admin/members");
  return r.ok ? { message: target === "plus" ? "유료 회원으로 지정했습니다" : "무료 회원으로 변경했습니다" } : { error: r.message };
}
