/** API 키 순수 함수 (DB 없음) */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export const KEY_PREFIX = "fk_";
export const DISPLAY_PREFIX_LEN = 11; // "fk_" + 8자

export function generateRawKey(): string {
  return KEY_PREFIX + randomBytes(32).toString("base64url");
}

export function hashKey(raw: string): string {
  return createHash("sha256").update(raw, "utf8").digest("hex");
}

export function keyDisplayPrefix(raw: string): string {
  return raw.slice(0, DISPLAY_PREFIX_LEN);
}

/** 형식 검사: fk_ + base64url 43자 (32바이트) */
export function isWellFormedKey(raw: string): boolean {
  return /^fk_[A-Za-z0-9_-]{43}$/.test(raw);
}

/** 해시(hex) 끼리 상수 시간 비교 */
export function safeEqualHex(a: string, b: string): boolean {
  const ba = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

export const WINDOW_MS = 60_000;

/**
 * 분당 한도 판단. recentCallTimes: 최근 60초 창 안의 호출 시각들(순서 무관).
 * 한도 이상이면 거부 — 가장 오래된 호출이 창에서 빠질 때까지 대기(올림, 최소 1초).
 */
export function evaluateRateLimit(
  recentCallTimes: Date[], limitPerMin: number, now: Date = new Date(),
): { ok: true } | { ok: false; retryAfterSec: number } {
  const inWindow = recentCallTimes.map((d) => d.getTime()).filter((t) => t > now.getTime() - WINDOW_MS);
  if (inWindow.length < limitPerMin) return { ok: true };
  // 한도 L 이면 (건수-L+1) 번째로 오래된 호출이 빠져야 슬롯이 생긴다
  const sorted = inWindow.sort((a, b) => a - b);
  const pivot = sorted[Math.max(0, sorted.length - limitPerMin)];
  const waitMs = pivot + WINDOW_MS - now.getTime();
  return { ok: false, retryAfterSec: Math.max(1, Math.ceil(waitMs / 1000)) };
}

export function validateKeyInput(i: { orgName: string; plan: string; rateLimitPerMin: number }): string | null {
  const org = i.orgName.trim();
  if (org.length < 1 || org.length > 100) return "조직명은 1~100자여야 합니다";
  if (i.plan !== "pilot" && i.plan !== "paid") return "플랜이 올바르지 않습니다";
  if (!Number.isInteger(i.rateLimitPerMin) || i.rateLimitPerMin < 1 || i.rateLimitPerMin > 10_000) return "분당 한도는 1~10000 사이 정수여야 합니다";
  return null;
}
