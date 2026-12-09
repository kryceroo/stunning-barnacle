import { describe, expect, it } from "vitest";
import { evaluateRateLimit, generateRawKey, hashKey, isWellFormedKey, keyDisplayPrefix, safeEqualHex, validateKeyInput } from "./pure";

describe("키 형식", () => {
  it("fk_ 접두, 43자 base64url, 매번 다름", () => {
    const a = generateRawKey(), b = generateRawKey();
    expect(a).toMatch(/^fk_[A-Za-z0-9_-]{43}$/);
    expect(isWellFormedKey(a)).toBe(true);
    expect(a).not.toBe(b);
    expect(isWellFormedKey("fk_short")).toBe(false);
  });
  it("해시는 sha256 hex, 접두사는 앞 11자", () => {
    expect(hashKey("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    const k = generateRawKey();
    expect(keyDisplayPrefix(k)).toBe(k.slice(0, 11));
    expect(keyDisplayPrefix(k)).toHaveLength(11);
  });
  it("safeEqualHex", () => {
    expect(safeEqualHex("aa", "aa")).toBe(true);
    expect(safeEqualHex("aa", "ab")).toBe(false);
    expect(safeEqualHex("aa", "aaa")).toBe(false);
  });
  it("발급 입력 검증", () => {
    expect(validateKeyInput({ orgName: "A", plan: "pilot", rateLimitPerMin: 60 })).toBeNull();
    expect(validateKeyInput({ orgName: " ", plan: "pilot", rateLimitPerMin: 60 })).not.toBeNull();
    expect(validateKeyInput({ orgName: "A", plan: "x", rateLimitPerMin: 60 })).not.toBeNull();
    expect(validateKeyInput({ orgName: "A", plan: "paid", rateLimitPerMin: 0 })).not.toBeNull();
    expect(validateKeyInput({ orgName: "A", plan: "paid", rateLimitPerMin: 1.5 })).not.toBeNull();
  });
});

describe("evaluateRateLimit", () => {
  const now = new Date("2026-12-09T00:10:00Z");
  const ago = (s: number) => new Date(now.getTime() - s * 1000);
  it("한도 미만이면 통과", () => {
    expect(evaluateRateLimit([ago(5), ago(10)], 3, now)).toEqual({ ok: true });
  });
  it("한도 도달 시 가장 오래된 호출 기준 대기", () => {
    expect(evaluateRateLimit([ago(50), ago(20), ago(5)], 3, now)).toEqual({ ok: false, retryAfterSec: 10 });
  });
  it("창 밖 호출은 무시", () => {
    expect(evaluateRateLimit([ago(61), ago(70), ago(5)], 2, now)).toEqual({ ok: true });
  });
  it("한도 초과 건수가 있어도 L번째 최신 기준", () => {
    // 한도 2, 호출 50s/30s/10s 전 → 슬롯은 30s 전 호출이 빠질 때(30초 뒤)
    expect(evaluateRateLimit([ago(50), ago(30), ago(10)], 2, now)).toEqual({ ok: false, retryAfterSec: 30 });
  });
  it("최소 1초", () => {
    expect(evaluateRateLimit([ago(59.9)], 1, now)).toEqual({ ok: false, retryAfterSec: 1 });
  });
});
