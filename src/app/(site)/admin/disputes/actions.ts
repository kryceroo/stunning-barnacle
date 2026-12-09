"use server";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth/session";
import { isUuid } from "@/lib/admin/datetime";
import { handleDispute } from "@/lib/admin/disputes";
import type { ActionState } from "../state";

export async function handleDisputeAction(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = String(fd.get("id") ?? "");
  const decision = String(fd.get("decision") ?? "");
  if (!isUuid(id) || (decision !== "accept" && decision !== "reject")) return { error: "잘못된 요청입니다" };
  const r = await handleDispute(id, decision, String(fd.get("adminNote") ?? ""));
  revalidatePath("/admin/disputes"); revalidatePath("/admin");
  return r.ok ? { message: decision === "accept" ? "수용 처리했습니다" : "기각 처리했습니다" } : { error: r.message };
}
