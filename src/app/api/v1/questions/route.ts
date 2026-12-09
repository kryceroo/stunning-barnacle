import { categoryEnum, questionStatusEnum, type Category, type QuestionStatus } from "@/db/schema";
import { errorResponse, optionsResponse, parseDateParam, withApiKey } from "../_lib/auth";
import { listV1Questions } from "../_lib/data";

export function OPTIONS() { return optionsResponse(); }

const pct1 = (p: number) => Math.round(p * 1000) / 10;

function intParam(v: string | null, def: number, min: number, max: number): number | null {
  if (v === null || v === "") return def;
  if (!/^\d+$/.test(v)) return null;
  return Math.min(Math.max(Number(v), min), max);
}

/** GET /api/v1/questions?status=&category=&updated_since=&limit=&offset= */
export const GET = withApiKey(async (_req, { url }) => {
  const sp = url.searchParams;
  const status = sp.get("status");
  const category = sp.get("category");
  if (status && !(questionStatusEnum.enumValues as readonly string[]).includes(status)) return errorResponse(400, "invalid_parameter", "status 값이 올바르지 않습니다.");
  if (category && !(categoryEnum.enumValues as readonly string[]).includes(category)) return errorResponse(400, "invalid_parameter", "category 값이 올바르지 않습니다.");
  const updatedSince = parseDateParam(sp.get("updated_since"));
  if (updatedSince === null) return errorResponse(400, "invalid_parameter", "updated_since 는 ISO 8601 형식이어야 합니다.");
  const limit = intParam(sp.get("limit"), 100, 1, 500);
  const offset = intParam(sp.get("offset"), 0, 0, 1_000_000);
  if (limit === null || offset === null) return errorResponse(400, "invalid_parameter", "limit/offset 은 정수여야 합니다.");
  if (status === "draft") return Response.json({ questions: [], count: 0, limit, offset });

  const rows = await listV1Questions({
    status: (status as QuestionStatus | null) ?? undefined,
    category: (category as Category | null) ?? undefined,
    updatedSince, limit, offset,
  });
  return Response.json({
    questions: rows.map((q) => ({
      slug: q.slug, title: q.title, category: q.category, status: q.status,
      openAt: q.openAt.toISOString(), closeAt: q.closeAt.toISOString(), resolveBy: q.resolveBy.toISOString(),
      result: {
        outcome: q.outcome,
        resolvedAt: q.resolvedAt ? q.resolvedAt.toISOString() : null,
      },
      aggregate: q.aggregate && {
        mean: q.aggregate.mean, meanPercent: pct1(q.aggregate.mean),
        elite: q.aggregate.elite, elitePercent: q.aggregate.elite === null ? null : pct1(q.aggregate.elite),
        forecasterCount: q.aggregate.forecasterCount, updatedAt: q.aggregate.updatedAt.toISOString(),
      },
    })),
    count: rows.length, limit, offset,
  });
});
