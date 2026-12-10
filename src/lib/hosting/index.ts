/**
 * 이용자 출제 사용자측 백엔드 계약 — 팀원1 구현 (5차). 정책 상수·자격 판정은 @/lib/policy/hosting (팀장 소유).
 * 원칙: 출제자는 판정하지 않는다(운영팀만) / 자기 질문에 예측 불가 / 경품 문구 금지 / 승인 전에는 draft 로 비공개.
 */
import type { HostEligibility } from "@/lib/policy/hosting";

export type HostStatus = {
  rights: "none" | "active" | "suspended";
  suspendedReason: string | null;
  eligibility: HostEligibility;
  quota: { usedThisWeek: number; weeklyLimit: number; pending: number; pendingLimit: number };
  /** rights==='active' && 자격 유지 && 한도 여유 */
  canSubmit: boolean;
};
export type HostQuestionInput = {
  title: string; description: string; category: string;
  resolutionCriteria: string; resolutionSource: string;
  openAt: Date; closeAt: Date; resolveBy: Date;
};
export type HostedSubmissionRow = {
  submissionId: string; questionId: string; slug: string; title: string;
  status: "submitted" | "approved" | "rejected" | "withdrawn"; reviewNote: string | null; createdAt: Date;
  /** 공개된 뒤 참여자 수(출제자 제외 distinct) */
  participants: number;
};
export type ReportReason = "defamation" | "election" | "illegal" | "misleading" | "other";

const todo = (): never => { throw new Error("TODO 팀원1"); };

/** 현재 자격·권한·한도. 자격 충족 + 권한 행 없음 + 정지 아님이면 자동 부여(ensureHostRights) 후 반환 */
export async function getHostStatus(_userId: string, _now?: Date): Promise<HostStatus> { return todo(); }
/** 자격 충족 시 host_rights(source=auto) 부여. 정지·차단·미충족이면 no-op. tick 에서도 호출(최근 활동자) */
export async function ensureHostRights(_userId: string, _now?: Date): Promise<void> { return todo(); }
/** 제출: 권한·자격·주간 한도·대기 한도·일정(validateHostSchedule)·준법(checkQuestionCompliance + checkHostedQuestionCompliance)·유사 질문 중복(similar.ts, 높은 유사도 차단) 검사 후 draft 질문(origin='user', createdBy) + host_submissions 생성 */
export async function submitHostedQuestion(_userId: string, _input: HostQuestionInput, _now?: Date): Promise<{ ok: true; questionId: string; slug: string } | { ok: false; errors: string[] }> { return todo(); }
/** 심사 전(submitted)일 때만 철회 → withdrawn + 질문 삭제(draft) */
export async function withdrawSubmission(_userId: string, _submissionId: string): Promise<{ ok: true } | { ok: false; error: string }> { return todo(); }
export async function listMySubmissions(_userId: string): Promise<HostedSubmissionRow[]> { return todo(); }
/** 질문 신고. 사용자당 질문당 1건. 서로 다른 신고자 HOST.reportAutoHide 명 누적 시 questions.hiddenAt 설정(임시 비공개). 차단/보호자 제한 사용자는 불가 */
export async function reportQuestion(_userId: string, _questionId: string, _reason: ReportReason, _detail: string): Promise<{ ok: true; autoHidden: boolean } | { ok: false; error: string }> { return todo(); }
/** 출제자 XP: 승인·공개된 사용자 질문의 서로 다른 참여자(출제자·제외 대상 빼고) ≥ HOST.xpMinParticipants 이면 질문당 1회 +HOST.xpPerQuestion, 주간 상한 HOST.xpWeeklyCap (kind 'host', refId=questionId). tick 에서 호출. 멱등 */
export async function awardHostXp(_now?: Date): Promise<{ awarded: number }> { return todo(); }
