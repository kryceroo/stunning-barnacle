"use server";
import { redirect } from "next/navigation";
import { decideConsent } from "@/lib/guardian";
import { clientIp } from "@/lib/auth/session";

async function decide(token: string, decision: "approve" | "reject") {
  const r = await decideConsent(token, decision, { ip: await clientIp() });
  const q = r.ok ? `done=${decision}` : `error=${encodeURIComponent(r.error)}`;
  redirect(`/guardian/consent/${encodeURIComponent(token)}?${q}`);
}

export async function approveAction(token: string) { await decide(token, "approve"); }
export async function rejectAction(token: string) { await decide(token, "reject"); }
