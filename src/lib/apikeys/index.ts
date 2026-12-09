/** [계약] B2B API 키 — 담당: 팀원3. 발급·폐기는 관리자 화면(팀원3), 검증·제한·기록은 B2B API(팀원4)가 호출 */
import type { ApiKey } from "@/db/schema";

/** 원본 키 형식: "fk_" + 32바이트 base64url. DB엔 sha256만. 원본은 이 반환값으로 한 번만 노출 */
export async function createApiKey(input: { orgName: string; plan: "pilot" | "paid"; rateLimitPerMin: number; note?: string }):
  Promise<{ id: string; key: string; keyPrefix: string }> { void input; throw new Error("TODO 팀원3"); }

export async function revokeApiKey(id: string): Promise<void> { void id; throw new Error("TODO 팀원3"); }

/** 키 목록 + 최근 30일 호출 수 */
export async function listApiKeys(): Promise<(ApiKey & { calls30d: number })[]> { throw new Error("TODO 팀원3"); }

/** "Authorization: Bearer <key>" 의 원본 키 검증. 폐기·없음이면 null. 성공 시 lastUsedAt 갱신 */
export async function verifyApiKey(rawKey: string): Promise<ApiKey | null> { void rawKey; throw new Error("TODO 팀원3"); }

/** 최근 60초 api_usage 건수로 분당 제한 판단 */
export async function checkRateLimit(apiKeyId: string, limitPerMin: number): Promise<{ ok: true } | { ok: false; retryAfterSec: number }> {
  void apiKeyId; void limitPerMin; throw new Error("TODO 팀원3");
}

export async function logApiUsage(apiKeyId: string, path: string, status: number): Promise<void> {
  void apiKeyId; void path; void status; throw new Error("TODO 팀원3");
}
