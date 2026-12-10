/**
 * 보호자 동의(만 14세 미만) 백엔드 계약 — 팀원4 구현 (5차).
 * 흐름: 가입(14세 미만) → users.guardianStatus='pending' + requestGuardianConsent → 이메일 outbox 에 동의 링크 적재
 *       → 보호자가 /guardian/consent/<token> 에서 동의/거부 → decideConsent 가 users.guardianStatus 갱신.
 * 주의: 이메일 토큰은 보호자 신원을 확인하지 못한다 → 임시 수단(method='email_token'). 휴대폰·카드 등 확인 수단 연동 시 method 로 교체.
 * 토큰 원문은 저장 금지(sha256 해시만). 링크는 outbox 본문에만 존재. 토큰 유효기간 7일.
 */
export const GUARDIAN = {
  tokenTtlDays: 7,
  consentVersion: "2026-12-v1",
  resendMinIntervalMinutes: 60,
  resendMaxTotal: 5,
  /** 동의 없이 이 일수가 지나면 계정·데이터 파기 (purgeUnconsentedMinors, 개인정보 최소 보유) */
  purgeAfterDays: 30,
} as const;

export type ConsentView = { status: "pending" | "approved" | "rejected" | "expired" | "superseded"; childDisplayName: string; expiresAt: Date };
export type GuardianState = {
  status: "none" | "pending" | "approved" | "rejected";
  guardianEmailMasked: string | null; // a***@example.com
  requestedAt: Date | null; expiresAt: Date | null;
  canResend: boolean; purgeAt: Date | null;
};

const todo = (): never => { throw new Error("TODO 팀원4"); };

/** 동의 요청 생성. 보호자 이메일은 본인 이메일과 달라야 한다. 이전 pending 은 superseded. outbox 적재(링크는 siteOrigin() 기반). 실패 시 {ok:false,error} */
export async function requestGuardianConsent(_input: { userId: string; guardianEmail: string; now?: Date }): Promise<{ ok: true } | { ok: false; error: string }> { return todo(); }
/** 토큰으로 요청 조회 (자녀 닉네임·만료만 노출. 이메일·출생연도 노출 금지). 없으면 null */
export async function getConsentByToken(_token: string, _now?: Date): Promise<ConsentView | null> { return todo(); }
/** 보호자의 결정. pending 이고 미만료일 때만 반영, 이미 결정된 건 멱등 처리(같은 결정이면 ok, 다르면 error). users.guardianStatus 갱신 */
export async function decideConsent(_token: string, _decision: "approve" | "reject", _ctx: { ip: string | null; now?: Date }): Promise<{ ok: true } | { ok: false; error: string }> { return todo(); }
export async function getGuardianState(_userId: string, _now?: Date): Promise<GuardianState> { return todo(); }
/** 재발송: 최소 간격·총 횟수 제한. 새 토큰 발급(이전 것은 superseded) */
export async function resendGuardianConsent(_userId: string, _now?: Date): Promise<{ ok: true } | { ok: false; error: string }> { return todo(); }
/** tick 작업: 만료 처리(expired) + purgeAfterDays 경과한 미동의 계정 삭제. 멱등 */
export async function expireAndPurgeConsents(_now?: Date): Promise<{ expired: number; purged: number }> { return todo(); }
