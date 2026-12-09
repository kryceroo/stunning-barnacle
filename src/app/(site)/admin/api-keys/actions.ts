"use server";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth/session";
import { isUuid } from "@/lib/admin/datetime";
import { createApiKey, revokeApiKey } from "@/lib/apikeys";
import { validateKeyInput } from "@/lib/apikeys/pure";

export type IssueState = { error?: string; issued?: { key: string; orgName: string; keyPrefix: string } } | undefined;

export async function issueKeyAction(_: IssueState, fd: FormData): Promise<IssueState> {
  await requireAdmin();
  const orgName = String(fd.get("orgName") ?? "").trim();
  const plan = String(fd.get("plan") ?? "");
  const rateLimitPerMin = Number(fd.get("rateLimitPerMin"));
  const note = String(fd.get("note") ?? "").trim().slice(0, 500);
  const err = validateKeyInput({ orgName, plan, rateLimitPerMin });
  if (err) return { error: err };
  const r = await createApiKey({ orgName, plan: plan as "pilot" | "paid", rateLimitPerMin, note: note || undefined });
  revalidatePath("/admin/api-keys");
  return { issued: { key: r.key, orgName, keyPrefix: r.keyPrefix } };
}

export async function revokeKeyAction(_: { error?: string; message?: string } | undefined, fd: FormData) {
  await requireAdmin();
  const id = String(fd.get("id") ?? "");
  if (!isUuid(id)) return { error: "잘못된 요청입니다" };
  await revokeApiKey(id);
  revalidatePath("/admin/api-keys");
  return { message: "폐기했습니다" };
}
