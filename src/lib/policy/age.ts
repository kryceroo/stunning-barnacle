/**
 * 연령 정책 — 팀장 소유 (순수 함수, DB 없음)
 *
 * 결정(사용자): 무료 가입은 누구나, 유료 가입은 만 19세 이상.
 * 법적 필요(확인 필요): 개인정보 보호법상 만 14세 미만 아동의 개인정보를 처리하려면 법정대리인 동의가 필요하다.
 *   → 가입은 누구나 가능하되, 14세 미만은 보호자 동의 전까지 기능 제한(guardianStatus pending/rejected).
 *   동의 확인 수단(현재 이메일 토큰)은 임시이며 법적 충분성이 확인되지 않았다 — docs/legal-questions.md 참고.
 *
 * 출생연도만 수집하므로 생일 전후를 알 수 없다 → 항상 "가능한 최소 만 나이"(연도차 - 1)로 보수적으로 판단한다.
 * 본인인증 업체 연동 후에는 인증 결과의 생년월일로 대체한다.
 */
export const MIN_SIGNUP_AGE = 0;
/** 이 나이 미만이면 보호자 동의 필요 */
export const GUARDIAN_CONSENT_AGE = 14;
/** 이용자 출제 최소 나이 */
export const MIN_HOST_AGE = 19;
export const MIN_PAID_AGE = 19;
/** 경품 수령 최소 나이 — 만 19세 미만은 법정대리인 동의 절차 구현 전까지 칭호·배지로 대체 (팀장 가정) */
export const MIN_PRIZE_AGE = 19;

const kstYear = (now: Date) => new Date(now.getTime() + 9 * 3600e3).getUTCFullYear();

export function isValidBirthYear(y: unknown, now = new Date()): y is number {
  return typeof y === "number" && Number.isInteger(y) && y >= 1900 && y <= kstYear(now);
}

/** 출생연도로 가능한 최소 만 나이 (생일 전일 수 있으므로 -1) */
export function minAgeFromBirthYear(birthYear: number, now = new Date()): number {
  return Math.max(0, kstYear(now) - birthYear - 1);
}

export type PolicyResult = { ok: true } | { ok: false; reason: string };

export function canSignUp(birthYear: number | null | undefined, now = new Date()): PolicyResult {
  if (!isValidBirthYear(birthYear, now)) return { ok: false, reason: "출생연도를 올바르게 선택해 주세요" };
  if (minAgeFromBirthYear(birthYear, now) < MIN_SIGNUP_AGE)
    return { ok: false, reason: `만 ${MIN_SIGNUP_AGE}세 미만은 보호자 동의 절차를 준비 중이라 아직 가입할 수 없습니다` };
  return { ok: true };
}

/** 보호자 동의가 필요한 나이인가 (출생연도만 아는 보수적 판단: 가능한 최소 나이 기준) */
export function needsGuardianConsent(birthYear: number | null | undefined, now = new Date()): boolean {
  return isValidBirthYear(birthYear, now) && minAgeFromBirthYear(birthYear, now) < GUARDIAN_CONSENT_AGE;
}
export type GuardianStatus = "none" | "pending" | "approved" | "rejected";
/** 보호자 동의 전/거부 상태 — 예측·순위·리그·공개 프로필·출제 모두 제한 */
export function isGuardianRestricted(status: GuardianStatus | null | undefined): boolean {
  return status === "pending" || status === "rejected";
}

type AgeSubject = { birthYear: number | null; identityVerifiedAt: Date | null };

/** 유료 회원: 만 19세 이상 + 본인인증 완료 (출생연도 자가신고만으로는 불가) */
export function canSubscribe(u: AgeSubject, now = new Date()): PolicyResult {
  if (!u.identityVerifiedAt) return { ok: false, reason: "유료 회원은 본인인증이 필요합니다" };
  if (!isValidBirthYear(u.birthYear, now)) return { ok: false, reason: "출생연도 정보가 없어 연령을 확인할 수 없습니다" };
  if (minAgeFromBirthYear(u.birthYear, now) < MIN_PAID_AGE) return { ok: false, reason: `유료 회원은 만 ${MIN_PAID_AGE}세 이상만 가입할 수 있습니다` };
  return { ok: true };
}

/** 경품 수령: 본인인증 + 만 19세 이상 (미만이면 점수·순위·칭호는 그대로, 경품만 제외) */
export function canClaimPrize(u: AgeSubject, now = new Date()): PolicyResult {
  if (!u.identityVerifiedAt) return { ok: false, reason: "경품 수령에는 본인인증이 필요합니다" };
  if (!isValidBirthYear(u.birthYear, now)) return { ok: false, reason: "연령을 확인할 수 없습니다" };
  if (minAgeFromBirthYear(u.birthYear, now) < MIN_PRIZE_AGE) return { ok: false, reason: `만 ${MIN_PRIZE_AGE}세 미만은 경품 대신 칭호·배지가 지급됩니다` };
  return { ok: true };
}
