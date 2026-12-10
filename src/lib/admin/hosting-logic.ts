/** 이용자 출제 운영 순수 로직 (DB 없음) */
import { HOST, validateHostSchedule } from "@/lib/policy/hosting";
import { isGuardianRestricted, minAgeFromBirthYear, type GuardianStatus } from "@/lib/policy/age";

export const NOTE_MIN = 5;
export const REPORT_ACTIONS = ["dismiss", "hide", "annul"] as const;
export type ReportAction = (typeof REPORT_ACTIONS)[number];
export const REPORT_REASON_LABELS: Record<string, string> = {
  defamation: "비방·명예훼손", election: "선거 관련", illegal: "불법 정보", misleading: "오해 소지", other: "기타",
};

export function validateNote(note: string | null | undefined, label = "사유"): string | null {
  return (note ?? "").trim().length >= NOTE_MIN ? null : `${label}를 ${NOTE_MIN}자 이상 입력하세요`;
}

export function isReportAction(s: string): s is ReportAction {
  return (REPORT_ACTIONS as readonly string[]).includes(s);
}

/** 운영자 출제권 부여 가능 여부 (자격 수치는 면제하되 나이·차단·보호자 제한은 불가) */
export function checkGrantable(
  u: { birthYear: number | null; banned: boolean; guardianStatus: GuardianStatus },
  now = new Date(),
): { ok: true } | { ok: false; reason: string } {
  if (u.banned) return { ok: false, reason: "차단된 계정에는 출제권을 부여할 수 없습니다" };
  if (isGuardianRestricted(u.guardianStatus)) return { ok: false, reason: "보호자 동의가 필요한 계정입니다" };
  if (u.birthYear === null) return { ok: false, reason: "출생연도가 확인되지 않아 부여할 수 없습니다" };
  if (minAgeFromBirthYear(u.birthYear, now) < HOST.minAge) return { ok: false, reason: `만 ${HOST.minAge}세 이상만 출제할 수 있습니다` };
  return { ok: true };
}

/**
 * 승인 시 일정 결정. openAt 은 override ?? 기존 값, 과거면 지금으로 당긴다.
 * 마감·판정일은 그대로 두고 정책(validateHostSchedule)으로 재검사.
 */
export function planApproval(
  q: { openAt: Date; closeAt: Date; resolveBy: Date },
  openAtOverride: Date | null | undefined,
  now = new Date(),
): { ok: true; openAt: Date } | { ok: false; message: string } {
  const wanted = openAtOverride ?? q.openAt;
  if (Number.isNaN(wanted.getTime())) return { ok: false, message: "공개 시각 형식이 올바르지 않습니다" };
  const openAt = wanted.getTime() < now.getTime() ? now : wanted;
  const err = validateHostSchedule({ openAt, closeAt: q.closeAt, resolveBy: q.resolveBy }, now);
  return err ? { ok: false, message: err } : { ok: true, openAt };
}

/** 신고 행 → 사유별 건수 (건수 내림차순) */
export function countReasons(reasons: string[]): { reason: string; label: string; count: number }[] {
  const m = new Map<string, number>();
  for (const r of reasons) m.set(r, (m.get(r) ?? 0) + 1);
  return [...m].map(([reason, count]) => ({ reason, label: REPORT_REASON_LABELS[reason] ?? reason, count }))
    .sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason));
}
