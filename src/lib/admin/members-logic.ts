/** 회원 관리 순수 로직 (DB 없음) */
import { canClaimPrize, canSubscribe, minAgeFromBirthYear, type PolicyResult } from "@/lib/policy/age";

export const MEMBER_SEARCH_MAX = 60;

/** 검색어 정규화: 공백 정리, 길이 제한, LIKE 와일드카드 이스케이프 */
export function normalizeMemberQuery(q: string | null | undefined): { text: string; like: string } | null {
  const text = (q ?? "").trim().slice(0, MEMBER_SEARCH_MAX);
  if (!text) return null;
  return { text, like: `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%` };
}

export type MemberSubject = { birthYear: number | null; identityVerifiedAt: Date | null; membership: "free" | "plus" };

/** 유료 회원 지정 가능 여부 (free 로 내리는 것은 항상 가능) */
export function checkMembershipChange(u: MemberSubject, target: "free" | "plus", now = new Date()): PolicyResult {
  if (target === "free") return { ok: true };
  return canSubscribe(u, now);
}

export function memberAgeInfo(u: MemberSubject, now = new Date()) {
  return {
    minAge: u.birthYear == null ? null : minAgeFromBirthYear(u.birthYear, now),
    identityVerified: !!u.identityVerifiedAt,
    canSubscribe: canSubscribe(u, now).ok,
    canClaimPrize: canClaimPrize(u, now).ok,
  };
}
