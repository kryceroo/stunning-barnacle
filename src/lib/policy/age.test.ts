import { describe, expect, it } from "vitest";
import { canClaimPrize, canSignUp, canSubscribe, minAgeFromBirthYear } from "./age";

const now = new Date("2026-12-10T03:00:00Z"); // KST 2026
const verified = new Date("2026-01-01");

describe("minAgeFromBirthYear (보수적)", () => {
  it("연도차 - 1", () => { expect(minAgeFromBirthYear(2000, now)).toBe(25); expect(minAgeFromBirthYear(2026, now)).toBe(0); });
  it("KST 새해 경계: UTC 12/31 16:00 은 이미 KST 다음 해", () => {
    expect(minAgeFromBirthYear(2000, new Date("2026-12-31T16:00:00Z"))).toBe(26);
  });
});
describe("canSignUp", () => {
  it("만 14세 이상 가능", () => expect(canSignUp(2010, now).ok).toBe(true)); // 최소 15
  it("2012년생은 보수적으로 차단(최소 13)", () => expect(canSignUp(2012, now).ok).toBe(false));
  it("미래·비정수·null 거부", () => {
    expect(canSignUp(2027, now).ok).toBe(false); expect(canSignUp(null, now).ok).toBe(false); expect(canSignUp(1999.5, now).ok).toBe(false);
  });
});
describe("canSubscribe (유료 19+)", () => {
  it("본인인증 없으면 불가", () => expect(canSubscribe({ birthYear: 1990, identityVerifiedAt: null }, now).ok).toBe(false));
  it("2007년생 최소 18 → 불가", () => expect(canSubscribe({ birthYear: 2007, identityVerifiedAt: verified }, now).ok).toBe(false));
  it("2006년생 최소 19 → 가능", () => expect(canSubscribe({ birthYear: 2006, identityVerifiedAt: verified }, now).ok).toBe(true));
  it("출생연도 없으면 불가", () => expect(canSubscribe({ birthYear: null, identityVerifiedAt: verified }, now).ok).toBe(false));
});
describe("canClaimPrize", () => {
  it("성인 + 인증이면 가능", () => expect(canClaimPrize({ birthYear: 1990, identityVerifiedAt: verified }, now).ok).toBe(true));
  it("미성년은 경품 제외", () => { const r = canClaimPrize({ birthYear: 2009, identityVerifiedAt: verified }, now); expect(r.ok).toBe(false); });
});
