/** 공개 API 직렬화 — 개인 식별 정보(이메일·userId·createdBy)는 절대 포함하지 않는다 */
import type { Question } from "@/db/schema";
import type { AggregateNow, AggregatePoint } from "@/lib/scoring";

export const PUBLIC_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120",
};

export function jsonResponse(body: unknown, status = 200): Response {
  const headers = status === 200 ? PUBLIC_HEADERS : { ...PUBLIC_HEADERS, "Cache-Control": "no-store" };
  return Response.json(body, { status, headers });
}

export function optionsResponse(): Response {
  return new Response(null, { status: 204, headers: { ...PUBLIC_HEADERS, "Access-Control-Max-Age": "86400" } });
}

const pct1 = (p: number) => Math.round(p * 1000) / 10;

export function publicAggregate(a: AggregateNow | null) {
  if (!a) return null;
  return {
    mean: a.mean,
    meanPercent: pct1(a.mean),
    elite: a.elite,
    elitePercent: a.elite === null ? null : pct1(a.elite),
    forecasterCount: a.forecasterCount,
    updatedAt: a.updatedAt.toISOString(),
  };
}

type PublicQuestionBase = Pick<Question, "slug" | "title" | "category" | "status" | "closeAt" | "resolveBy" | "outcome">;

export function publicQuestionBase(q: PublicQuestionBase) {
  return {
    slug: q.slug,
    title: q.title,
    category: q.category,
    status: q.status,
    closeAt: q.closeAt.toISOString(),
    resolveBy: q.resolveBy.toISOString(),
    outcome: q.outcome,
  };
}

export function publicQuestionDetail(q: Question) {
  return {
    ...publicQuestionBase(q),
    description: q.description,
    resolutionCriteria: q.resolutionCriteria,
    resolutionSource: q.resolutionSource,
    openAt: q.openAt.toISOString(),
    resolvedAt: q.resolvedAt ? q.resolvedAt.toISOString() : null,
    resolutionNote: q.resolutionNote,
  };
}

export function publicHistory(points: AggregatePoint[]) {
  return points.map((p) => ({
    timestamp: p.t.toISOString(),
    mean: p.mean,
    elite: p.elite,
    forecasterCount: p.forecasterCount,
  }));
}

/** CSV 직렬화: timestamp(ISO), mean, elite, forecaster_count. elite 없으면 빈 칸 */
export function historyToCsv(points: AggregatePoint[]): string {
  const rows = ["timestamp,mean,elite,forecaster_count"];
  for (const p of points) {
    rows.push([
      p.t.toISOString(),
      String(p.mean),
      p.elite === null ? "" : String(p.elite),
      String(p.forecasterCount),
    ].join(","));
  }
  return rows.join("\r\n") + "\r\n";
}
