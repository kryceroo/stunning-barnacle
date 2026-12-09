/**
 * v1 공통 래퍼 — Bearer 키 검증 → 분당 제한 → 핸들러 → 사용량 기록.
 * 키가 확인된 요청은 성공·실패(429·500 포함) 모두 api_usage 에 기록한다.
 * 키가 없거나 틀린 요청(401)은 귀속할 키가 없어 기록하지 않는다.
 */
import type { ApiKey } from "@/db/schema";
import { checkRateLimit, logApiUsage, verifyApiKey } from "@/lib/apikeys";
import { parseBearer } from "./bearer";

export const V1_BASE_HEADERS: Record<string, string> = {
  // 키가 브라우저에 노출되는 용도로 쓰지 말 것 — 문서에 경고. CORS 는 서버 간 호출 편의를 위해 허용
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
  "Access-Control-Expose-Headers": "X-RateLimit-Limit, Retry-After",
  "Cache-Control": "no-store",
};

export function optionsResponse(): Response {
  return new Response(null, { status: 204, headers: { ...V1_BASE_HEADERS, "Access-Control-Max-Age": "86400" } });
}

export function errorResponse(status: number, code: string, message: string, extra: Record<string, string> = {}): Response {
  return Response.json({ error: { code, message } }, { status, headers: { ...V1_BASE_HEADERS, ...extra } });
}

export type V1Context<P> = { key: ApiKey; params: P; url: URL };

function withHeaders(res: Response, extra: Record<string, string>): Response {
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries({ ...V1_BASE_HEADERS, ...extra })) headers.set(k, v);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

export function withApiKey<P = Record<string, never>>(
  handler: (req: Request, ctx: V1Context<P>) => Promise<Response>,
) {
  return async (req: Request, routeCtx?: { params: Promise<P> }): Promise<Response> => {
    const url = new URL(req.url);
    const raw = parseBearer(req.headers.get("authorization"));
    if (!raw) {
      return errorResponse(401, "unauthorized", "Authorization: Bearer <key> 헤더가 필요합니다.", { "WWW-Authenticate": 'Bearer realm="forecast-v1"' });
    }
    const key = await verifyApiKey(raw);
    if (!key) {
      return errorResponse(401, "invalid_key", "유효하지 않거나 폐기된 키입니다.", { "WWW-Authenticate": 'Bearer realm="forecast-v1", error="invalid_token"' });
    }

    const limitHeader = { "X-RateLimit-Limit": String(key.rateLimitPerMin) };
    const record = async (status: number) => {
      try { await logApiUsage(key.id, url.pathname, status); } catch (e) { console.error("[v1] logApiUsage failed", e); }
    };

    const rl = await checkRateLimit(key.id, key.rateLimitPerMin);
    if (!rl.ok) {
      await record(429);
      return errorResponse(429, "rate_limited", "분당 요청 한도를 초과했습니다.", { ...limitHeader, "Retry-After": String(Math.max(1, Math.ceil(rl.retryAfterSec))) });
    }

    let res: Response;
    try {
      const params = (routeCtx ? await routeCtx.params : {}) as P;
      res = await handler(req, { key, params, url });
    } catch (e) {
      console.error("[v1] handler error", e);
      res = errorResponse(500, "internal_error", "서버 오류가 발생했습니다.");
    }
    await record(res.status);
    return withHeaders(res, limitHeader);
  };
}

/** ISO 8601 날짜/시각 쿼리 파라미터 파싱. 없으면 undefined, 형식 오류면 null */
export function parseDateParam(v: string | null): Date | undefined | null {
  if (v === null || v === "") return undefined;
  if (!/^\d{4}-\d{2}-\d{2}([T ][\d:.]+(Z|[+-]\d{2}:?\d{2})?)?$/.test(v)) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}
