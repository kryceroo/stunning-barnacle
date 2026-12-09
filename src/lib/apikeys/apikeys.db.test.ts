import { afterAll, describe, expect, it } from "vitest";
import { inArray } from "drizzle-orm";

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://forecast:forecast@localhost:5432/forecast_test";
const { db } = await import("@/db");
const { apiKeys, apiUsage } = await import("@/db/schema");
const svc = await import("./index");

const ids: string[] = [];
afterAll(async () => { if (ids.length) await db.delete(apiKeys).where(inArray(apiKeys.id, ids)); });

describe("API 키 DB", () => {
  it("create → verify → revoke → verify null", async () => {
    const c = await svc.createApiKey({ orgName: "t3-테스트", plan: "pilot", rateLimitPerMin: 2 });
    ids.push(c.id);
    expect(c.key.startsWith("fk_")).toBe(true);
    expect(c.keyPrefix).toBe(c.key.slice(0, 11));
    const v = await svc.verifyApiKey(c.key);
    expect(v?.id).toBe(c.id);
    expect(v?.lastUsedAt).toBeInstanceOf(Date);
    expect(await svc.verifyApiKey(c.key + "x")).toBeNull();
    expect(await svc.verifyApiKey("fk_" + "A".repeat(43))).toBeNull();
    await svc.revokeApiKey(c.id);
    expect(await svc.verifyApiKey(c.key)).toBeNull();
  });

  it("rate limit 과 목록의 30일 호출 수", async () => {
    const c = await svc.createApiKey({ orgName: "t3-limit", plan: "paid", rateLimitPerMin: 2 });
    ids.push(c.id);
    expect(await svc.checkRateLimit(c.id, 2)).toEqual({ ok: true });
    await svc.logApiUsage(c.id, "/api/v1/x", 200);
    await svc.logApiUsage(c.id, "/api/v1/x", 200);
    const r = await svc.checkRateLimit(c.id, 2);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.retryAfterSec).toBeGreaterThanOrEqual(1);
    // 31일 전 호출은 30일 집계에서 제외
    await db.insert(apiUsage).values({ apiKeyId: c.id, path: "/old", status: 200, createdAt: new Date(Date.now() - 31 * 86400_000) });
    const mine = (await svc.listApiKeys()).find((k) => k.id === c.id);
    expect(mine?.calls30d).toBe(2);
  });
});

describe("checkRateLimit 429 제외", () => {
  it("429 로 기록된 호출은 한도 계산에 세지 않는다", async () => {
    const k = await svc.createApiKey({ orgName: "e2e-rl-429", plan: "pilot", rateLimitPerMin: 2 });
    ids.push(k.id);
    await svc.logApiUsage(k.id, "/x", 200);
    await svc.logApiUsage(k.id, "/x", 429);
    await svc.logApiUsage(k.id, "/x", 429);
    expect((await svc.checkRateLimit(k.id, 2)).ok).toBe(true); // 200 한 건뿐
    await svc.logApiUsage(k.id, "/x", 200);
    expect((await svc.checkRateLimit(k.id, 2)).ok).toBe(false);
  });
});
