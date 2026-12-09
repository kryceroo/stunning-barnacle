import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  verifyApiKey: vi.fn(), checkRateLimit: vi.fn(), logApiUsage: vi.fn(),
  getQuestionBySlug: vi.fn(), getAggregateHistory: vi.fn(),
}));
vi.mock("@/lib/apikeys", () => ({ verifyApiKey: m.verifyApiKey, checkRateLimit: m.checkRateLimit, logApiUsage: m.logApiUsage }));
vi.mock("@/lib/questions/queries", () => ({ getQuestionBySlug: m.getQuestionBySlug }));
vi.mock("@/lib/scoring", () => ({ getAggregateHistory: m.getAggregateHistory }));

import { GET } from "../questions/[slug]/series/route";

const key = { id: "k1", rateLimitPerMin: 30 };
const call = (url: string, headers: Record<string, string> = { authorization: "Bearer fk_test" }) =>
  GET(new Request(url, { headers }), { params: Promise.resolve({ slug: "q1" }) });
const URL1 = "http://x/api/v1/questions/q1/series";

beforeEach(() => {
  vi.clearAllMocks();
  m.verifyApiKey.mockResolvedValue(key);
  m.checkRateLimit.mockResolvedValue({ ok: true });
  m.logApiUsage.mockResolvedValue(undefined);
  m.getQuestionBySlug.mockResolvedValue({ id: "id1", slug: "q1", status: "open" });
  m.getAggregateHistory.mockResolvedValue([
    { t: new Date("2026-12-01T10:00:00Z"), mean: 0.4, elite: null, forecasterCount: 3 },
    { t: new Date("2026-12-01T10:30:00Z"), mean: 0.5, elite: 0.6, forecasterCount: 4 },
    { t: new Date("2026-12-02T10:30:00Z"), mean: 0.7, elite: 0.6, forecasterCount: 5 },
  ]);
});

describe("v1 래퍼 (series 라우트)", () => {
  it("헤더 없음 → 401, 기록 없음", async () => {
    const r = await call(URL1, {});
    expect(r.status).toBe(401);
    expect(r.headers.get("www-authenticate")).toMatch(/Bearer/);
    expect(m.verifyApiKey).not.toHaveBeenCalled();
    expect(m.logApiUsage).not.toHaveBeenCalled();
  });
  it("폐기·없는 키 → 401", async () => {
    m.verifyApiKey.mockResolvedValue(null);
    const r = await call(URL1);
    expect(r.status).toBe(401);
    expect((await r.json()).error.code).toBe("invalid_key");
    expect(m.logApiUsage).not.toHaveBeenCalled();
  });
  it("한도 초과 → 429 + Retry-After + 기록", async () => {
    m.checkRateLimit.mockResolvedValue({ ok: false, retryAfterSec: 12.2 });
    const r = await call(URL1);
    expect(r.status).toBe(429);
    expect(r.headers.get("retry-after")).toBe("13");
    expect(r.headers.get("x-ratelimit-limit")).toBe("30");
    expect(m.logApiUsage).toHaveBeenCalledWith("k1", "/api/v1/questions/q1/series", 429);
  });
  it("200: 헤더·기록·다운샘플", async () => {
    const r = await call(URL1 + "?interval=day");
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(r.headers.get("x-ratelimit-limit")).toBe("30");
    const body = await r.json();
    expect(body.points.map((p: { mean: number }) => p.mean)).toEqual([0.5, 0.7]);
    expect(JSON.stringify(body)).not.toMatch(/userId|email/i);
    expect(m.logApiUsage).toHaveBeenCalledWith("k1", "/api/v1/questions/q1/series", 200);
  });
  it("from/to 필터", async () => {
    const r = await call(URL1 + "?from=2026-12-01T10:15:00Z&to=2026-12-01T23:00:00Z");
    expect((await r.json()).count).toBe(1);
  });
  it("잘못된 interval → 400 (기록됨), 없는 질문 → 404, draft → 404", async () => {
    expect((await call(URL1 + "?interval=week")).status).toBe(400);
    m.getQuestionBySlug.mockResolvedValue(null);
    expect((await call(URL1)).status).toBe(404);
    m.getQuestionBySlug.mockResolvedValue({ id: "i", slug: "q1", status: "draft" });
    expect((await call(URL1)).status).toBe(404);
    expect(m.logApiUsage).toHaveBeenCalledTimes(3);
  });
  it("핸들러 예외 → 500 JSON", async () => {
    m.getAggregateHistory.mockRejectedValue(new Error("boom"));
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await call(URL1);
    expect(r.status).toBe(500);
    expect(m.logApiUsage).toHaveBeenCalledWith("k1", "/api/v1/questions/q1/series", 500);
    spy.mockRestore();
  });
  it("logApiUsage 실패해도 응답은 유지", async () => {
    m.logApiUsage.mockRejectedValue(new Error("db"));
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await call(URL1)).status).toBe(200);
    spy.mockRestore();
  });
});
