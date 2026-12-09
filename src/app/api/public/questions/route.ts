import type { NextRequest } from "next/server";
import { categoryEnum, questionStatusEnum, type Category, type QuestionStatus } from "@/db/schema";
import { listQuestions } from "@/lib/questions/queries";
import { jsonResponse, optionsResponse, publicAggregate, publicQuestionBase } from "../_lib/serialize";

export function OPTIONS() { return optionsResponse(); }

/** GET /api/public/questions?status=&category= — draft 는 어떤 경우에도 노출하지 않는다 */
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const status = sp.get("status");
  const category = sp.get("category");
  if (status && !(questionStatusEnum.enumValues as readonly string[]).includes(status)) {
    return jsonResponse({ error: "invalid status" }, 400);
  }
  if (status === "draft") return jsonResponse({ questions: [] });
  if (category && !(categoryEnum.enumValues as readonly string[]).includes(category)) {
    return jsonResponse({ error: "invalid category" }, 400);
  }
  const statuses: QuestionStatus[] = status
    ? [status as QuestionStatus]
    : ["open", "closed", "resolved", "annulled"];
  const rows = await listQuestions({ status: statuses, category: (category as Category | null) ?? undefined, limit: 200 });
  return jsonResponse({
    questions: rows
      .filter((q) => q.status !== "draft")
      .map((q) => ({
        ...publicQuestionBase(q),
        aggregate: publicAggregate(q.aggregate),
        change24h: q.change24h,
      })),
  });
}
