import type { NextRequest } from "next/server";
import { runTick } from "@/lib/jobs";
import { checkCronAuth } from "../auth";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function handle(req: NextRequest) {
  const auth = checkCronAuth(req.headers.get("authorization"), process.env.CRON_SECRET);
  if (auth === "not_configured") return Response.json({ error: "cron not configured" }, { status: 503 });
  if (auth === "unauthorized") return Response.json({ error: "unauthorized" }, { status: 401 });
  try {
    const result = await runTick();
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("cron tick 실패", e);
    return Response.json({ error: "tick failed" }, { status: 500 });
  }
}

export const GET = handle;
export const POST = handle;
