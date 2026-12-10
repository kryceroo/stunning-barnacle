/**
 * 이용자 출제 정책 — 팀장 소유 (순수 함수).
 * 원칙: 출제권은 "정확도·참여"로만 얻고 돈으로 살 수 없다(유료 회원 여부 무관). 이용자는 경품을 걸 수 없다.
 * 판정은 항상 운영팀이 한다(출제자 이해충돌 방지). 출제자는 자기 질문에 예측할 수 없다.
 */
import { isGuardianRestricted, minAgeFromBirthYear, MIN_HOST_AGE, type GuardianStatus } from "./age";

export const HOST = {
  minAge: MIN_HOST_AGE,
  minResolved: 30,
  maxMeanBrier: 0.2,
  minAccountDays: 30,
  weeklySubmissions: 2,
  maxPendingSubmissions: 3,
  /** 서로 다른 신고자 N명 누적 시 자동 임시 비공개 */
  reportAutoHide: 5,
  /** 승인된 질문이 서로 다른 참여자 N명(출제자 제외)을 넘으면 출제자 XP */
  xpMinParticipants: 10,
  xpPerQuestion: 10,
  xpWeeklyCap: 30,
  minOpenDays: 3,
  maxOpenDays: 180,
} as const;

export type HostFacts = {
  birthYear: number | null;
  guardianStatus: GuardianStatus;
  banned: boolean;
  hasOpenFlag: boolean;
  resolvedCount: number;
  meanBrier: number | null;
  accountAgeDays: number;
};
export type HostCheck = { key: string; label: string; ok: boolean; current: string; need: string };
export type HostEligibility = { ok: boolean; checks: HostCheck[] };

export function hostEligibility(f: HostFacts, now = new Date()): HostEligibility {
  const age = f.birthYear === null ? null : minAgeFromBirthYear(f.birthYear, now);
  const checks: HostCheck[] = [
    { key: "age", label: "나이", ok: age !== null && age >= HOST.minAge, current: age === null ? "미확인" : `만 ${age}세 이상`, need: `만 ${HOST.minAge}세 이상` },
    { key: "resolved", label: "확정된 질문 예측 수", ok: f.resolvedCount >= HOST.minResolved, current: `${f.resolvedCount}건`, need: `${HOST.minResolved}건 이상` },
    { key: "brier", label: "평균 Brier", ok: f.meanBrier !== null && f.meanBrier < HOST.maxMeanBrier, current: f.meanBrier === null ? "기록 없음" : f.meanBrier.toFixed(3), need: `${HOST.maxMeanBrier} 미만` },
    { key: "account", label: "가입 기간", ok: f.accountAgeDays >= HOST.minAccountDays, current: `${Math.floor(f.accountAgeDays)}일`, need: `${HOST.minAccountDays}일 이상` },
    { key: "standing", label: "계정 상태", ok: !f.banned && !f.hasOpenFlag && !isGuardianRestricted(f.guardianStatus), current: f.banned ? "차단됨" : f.hasOpenFlag ? "검토 중인 어뷰징 플래그" : isGuardianRestricted(f.guardianStatus) ? "보호자 동의 필요" : "정상", need: "정상" },
  ];
  return { ok: checks.every((c) => c.ok), checks };
}

/** 질문 일정 검증: 마감은 공개 후 minOpenDays~maxOpenDays 사이, 판정 예정일은 마감 이후 */
export function validateHostSchedule(s: { openAt: Date; closeAt: Date; resolveBy: Date }, now = new Date()): string | null {
  const day = 86400e3;
  if (s.closeAt <= s.openAt) return "마감은 공개 시각 이후여야 합니다";
  if (s.closeAt.getTime() - Math.max(s.openAt.getTime(), now.getTime()) < HOST.minOpenDays * day) return `예측 기간은 최소 ${HOST.minOpenDays}일이어야 합니다`;
  if (s.closeAt.getTime() - now.getTime() > HOST.maxOpenDays * day) return `예측 기간은 최대 ${HOST.maxOpenDays}일입니다`;
  if (s.resolveBy < s.closeAt) return "판정 예정일은 마감 이후여야 합니다";
  return null;
}
