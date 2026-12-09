import { getQuestionBySlug } from "@/lib/questions/queries";
import { getAggregateHistory } from "@/lib/scoring";
import { publicHistory } from "@/app/api/public/_lib/serialize";
import { errorResponse, optionsResponse, parseDateParam, withApiKey } from "../../../_lib/auth";
import { downsample, isInterval } from "../../../_lib/downsample";

export function OPTIONS() { return optionsResponse(); }

/** GET /api/v1/questions/[slug]/series?from=&to=&interval=raw|hour|day */
export const GET = withApiKey<{ slug: string }>(async (_req, { url, params }) => {
  const sp = url.searchParams;
  const interval = sp.get("interval") ?? "raw";
  if (!isInterval(interval)) return errorResponse(400, "invalid_parameter", "interval 은 raw, hour, day 중 하나여야 합니다.");
  const from = parseDateParam(sp.get("from"));
  const to = parseDateParam(sp.get("to"));
  if (from === null || to === null) return errorResponse(400, "invalid_parameter", "from/to 는 ISO 8601 형식이어야 합니다.");
  if (from && to && from > to) return errorResponse(400, "invalid_parameter", "from 이 to 보다 늦습니다.");

  const q = await getQuestionBySlug(params.slug);
  if (!q || q.status === "draft") return errorResponse(404, "not_found", "질문을 찾을 수 없습니다.");

  const all = await getAggregateHistory(q.id);
  const filtered = all.filter((p) => (!from || p.t >= from) && (!to || p.t <= to));
  const points = downsample(filtered, interval);
  return Response.json({ slug: q.slug, interval, count: points.length, points: publicHistory(points) });
});
