"use server";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth/session";
import { isUuid } from "@/lib/admin/datetime";
import { markOutboxSent } from "@/lib/admin/hosting";
import type { ActionState } from "../state";

export async function markSentAction(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = String(fd.get("id") ?? "");
  if (!isUuid(id)) return { error: "잘못된 요청입니다" };
  const r = await markOutboxSent(id);
  revalidatePath("/admin/outbox");
  return r.ok ? { message: "발송 처리했습니다" } : { error: r.message };
}
