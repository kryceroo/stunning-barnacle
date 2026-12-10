"use server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth/session";
import { resendGuardianConsent } from "@/lib/guardian";
import type { ActionState } from "../../admin/state";

export async function resendAction(_: ActionState, _fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const r = await resendGuardianConsent(user.id);
  if (!r.ok) return { error: r.error };
  revalidatePath("/guardian/pending");
  return { message: "보호자 이메일로 동의 요청을 다시 보냈습니다." };
}
