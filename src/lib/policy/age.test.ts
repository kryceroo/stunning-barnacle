import { describe, expect, it } from "vitest";
import { canClaimPrize, canSignUp, canSubscribe, isGuardianRestricted, minAgeFromBirthYear, needsGuardianConsent } from "./age";

const now = new Date("2026-12-10T03:00:00Z"); // KST 2026
const verified = new Date("2026-01-01");

describe("minAgeFromBirthYear (보수적)", () => {
  it("연도차 - 1", () => { expect(minAgeFromBirthYear(2000, now)).toBe(25); expect(minAgeFromBirthYear(2026, now)).toBe(0); });
  it("KST 새해 경계: UTC 12/31 16:00 은 이미 KST 다음 해", () => {
    expect(minAgeFromBirthYear(2000, new Date("2026-12-31T16:00:00Z"))).toBe(26);
  });
});
describe("canSignUp", () => {
  it("누구나 가입 가능(보호자 동의는 별도)", () => { expect(canSignUp(2010, now).ok).toBe(true); expect(canSignUp(2020, now).ok).toBe(true); });
  it("보호자 동의 필요 판정(보수적)", () => {
    expect(needsGuardianConsent(2012, now)).toBe(true); // 최소 13
    expect(needsGuardianConsent(2011, now)).toBe(false); // 최소 14
    expect(needsGuardianConsent(null, now)).toBe(false);
  });
  it("보호자 동의 전/거부는 제한", () => { expect(isGuardianRestricted("pending")).toBe(true); expect(isGuardianRestricted("rejected")).toBe(true); expect(isGuardianRestricted("approved")).toBe(false); expect(isGuardianRestricted("none")).toBe(false); });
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
