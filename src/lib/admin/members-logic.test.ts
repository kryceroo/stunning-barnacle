import { describe, expect, it } from "vitest";
import { checkMembershipChange, memberAgeInfo, normalizeMemberQuery } from "./members-logic";

const NOW = new Date("2026-06-01T00:00:00Z");
const adult = { birthYear: 1990, identityVerifiedAt: new Date("2026-01-01"), membership: "free" as const };

describe("normalizeMemberQuery", () => {
  it("빈 값은 null, 와일드카드 이스케이프", () => {
    expect(normalizeMemberQuery("  ")).toBeNull();
    expect(normalizeMemberQuery(undefined)).toBeNull();
    expect(normalizeMemberQuery(" a%_b ")?.like).toBe("%a\\%\\_b%");
  });
  it("길이 제한", () => expect(normalizeMemberQuery("x".repeat(200))?.text).toHaveLength(60));
});

describe("checkMembershipChange", () => {
  it("성인+본인인증이면 plus 가능", () => expect(checkMembershipChange(adult, "plus", NOW).ok).toBe(true));
  it("본인인증 없으면 거부", () => {
    const r = checkMembershipChange({ ...adult, identityVerifiedAt: null }, "plus", NOW);
    expect(r.ok).toBe(false);
  });
  it("미성년·출생연도 없음 거부", () => {
    expect(checkMembershipChange({ ...adult, birthYear: 2010 }, "plus", NOW).ok).toBe(false);
    expect(checkMembershipChange({ ...adult, birthYear: null }, "plus", NOW).ok).toBe(false);
  });
  it("free 로 내리는 건 항상 가능", () =>
    expect(checkMembershipChange({ birthYear: null, identityVerifiedAt: null, membership: "plus" }, "free", NOW).ok).toBe(true));
});

describe("memberAgeInfo", () => {
  it("최소 나이는 연도차-1", () => expect(memberAgeInfo(adult, NOW).minAge).toBe(35));
  it("출생연도 없으면 null", () => expect(memberAgeInfo({ ...adult, birthYear: null }, NOW).minAge).toBeNull());
});
