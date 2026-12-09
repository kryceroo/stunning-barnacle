import type { NextRequest } from "next/server";
import { getQuestionBySlug } from "@/lib/questions/queries";
import { getAggregateHistory, getCurrentAggregate } from "@/lib/scoring";
import { jsonResponse, optionsResponse, publicAggregate, publicHistory, publicQuestionDetail } from "../../_lib/serialize";

export function OPTIONS() { return optionsResponse(); }

/** GET /api/public/questions/[slug] — 상세 + 집계 시계열 */
export async function GET(_req: NextRequest, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;
  const q = await getQuestionBySlug(slug);
  if (!q || q.status === "draft") return jsonResponse({ error: "not found" }, 404);
  const [aggregate, history] = await Promise.all([getCurrentAggregate(q.id), getAggregateHistory(q.id)]);
  return jsonResponse({
    question: publicQuestionDetail(q),
    aggregate: publicAggregate(aggregate),
    history: publicHistory(history),
  });
}
