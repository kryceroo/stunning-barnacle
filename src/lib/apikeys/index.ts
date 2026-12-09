/** [계약] B2B API 키 — 담당: 팀원3. 발급·폐기는 관리자 화면(팀원3), 검증·제한·기록은 B2B API(팀원4)가 호출 */
import { and, eq, gt, isNull, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { apiKeys, apiUsage, type ApiKey } from "@/db/schema";
import { evaluateRateLimit, generateRawKey, hashKey, isWellFormedKey, keyDisplayPrefix, safeEqualHex, validateKeyInput, WINDOW_MS } from "./pure";

/** 원본 키 형식: "fk_" + 32바이트 base64url. DB엔 sha256만. 원본은 이 반환값으로 한 번만 노출 */
export async function createApiKey(input: { orgName: string; plan: "pilot" | "paid"; rateLimitPerMin: number; note?: string }):
  Promise<{ id: string; key: string; keyPrefix: string }> {
  const err = validateKeyInput(input);
  if (err) throw new Error(err);
  const key = generateRawKey();
  const keyPrefix = keyDisplayPrefix(key);
  const [row] = await db.insert(apiKeys).values({
    orgName: input.orgName.trim(), keyHash: hashKey(key), keyPrefix, plan: input.plan,
    rateLimitPerMin: input.rateLimitPerMin, note: input.note?.trim() || null,
  }).returning({ id: apiKeys.id });
  return { id: row.id, key, keyPrefix };
}

export async function revokeApiKey(id: string): Promise<void> {
  await db.update(apiKeys).set({ revokedAt: new Date() }).where(and(eq(apiKeys.id, id), isNull(apiKeys.revokedAt)));
}

/** 키 목록 + 최근 30일 호출 수 (한 쿼리, 상관 서브쿼리 없이 LEFT JOIN 집계) */
export async function listApiKeys(): Promise<(ApiKey & { calls30d: number })[]> {
  const since = new Date(Date.now() - 30 * 24 * 3600_000);
  const calls = db.select({ apiKeyId: apiUsage.apiKeyId, n: sql<number>`count(*)::int`.as("n") })
    .from(apiUsage).where(gt(apiUsage.createdAt, since)).groupBy(apiUsage.apiKeyId).as("calls");
  const rows = await db.select({ key: apiKeys, calls30d: sql<number>`coalesce(${calls.n}, 0)::int` })
    .from(apiKeys).leftJoin(calls, eq(calls.apiKeyId, apiKeys.id))
    .orderBy(sql`${apiKeys.createdAt} desc`);
  return rows.map((r) => ({ ...r.key, calls30d: r.calls30d }));
}

/** "Authorization: Bearer <key>" 의 원본 키 검증. 폐기·없음이면 null. 성공 시 lastUsedAt 갱신 */
export async function verifyApiKey(rawKey: string): Promise<ApiKey | null> {
  if (typeof rawKey !== "string" || !isWellFormedKey(rawKey)) return null;
  const h = hashKey(rawKey);
  const [row] = await db.select().from(apiKeys).where(eq(apiKeys.keyHash, h)).limit(1);
  if (!row || row.revokedAt || !safeEqualHex(row.keyHash, h)) return null;
  const now = new Date();
  await db.update(apiKeys).set({ lastUsedAt: now }).where(eq(apiKeys.id, row.id));
  return { ...row, lastUsedAt: now };
}

/** 최근 60초 api_usage 건수로 분당 제한 판단 */
export async function checkRateLimit(apiKeyId: string, limitPerMin: number): Promise<{ ok: true } | { ok: false; retryAfterSec: number }> {
  const now = new Date();
  const since = new Date(now.getTime() - WINDOW_MS);
  // 한도 이상 필요한 만큼만 최근순으로 가져온다 (limit+0 건이면 충분).
  // 429(한도 초과로 거절된 요청)는 세지 않는다 — 세면 계속 두드리는 클라이언트의 차단이 끝나지 않는다
  const rows = await db.select({ t: apiUsage.createdAt }).from(apiUsage)
    .where(and(eq(apiUsage.apiKeyId, apiKeyId), gt(apiUsage.createdAt, since), ne(apiUsage.status, 429)))
    .orderBy(sql`${apiUsage.createdAt} desc`).limit(Math.max(1, limitPerMin));
  return evaluateRateLimit(rows.map((r) => r.t), limitPerMin, now);
}

export async function logApiUsage(apiKeyId: string, path: string, status: number): Promise<void> {
  await db.insert(apiUsage).values({ apiKeyId, path: path.slice(0, 500), status });
}
