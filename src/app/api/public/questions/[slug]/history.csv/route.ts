import type { NextRequest } from "next/server";
import { getQuestionBySlug } from "@/lib/questions/queries";
import { getAggregateHistory } from "@/lib/scoring";
import { PUBLIC_HEADERS, historyToCsv, jsonResponse, optionsResponse } from "../../../_lib/serialize";

export function OPTIONS() { return optionsResponse(); }

/** GET /api/public/questions/[slug]/history.csv */
export async function GET(_req: NextRequest, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;
  const q = await getQuestionBySlug(slug);
  if (!q || q.status === "draft") return jsonResponse({ error: "not found" }, 404);
  const csv = historyToCsv(await getAggregateHistory(q.id));
  return new Response(csv, {
    headers: {
      ...PUBLIC_HEADERS,
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${q.slug.replace(/[^a-zA-Z0-9_-]/g, "_")}-history.csv"`,
    },
  });
}
