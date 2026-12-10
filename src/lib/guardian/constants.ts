/** 보호자 동의 상수 — 페이지(규칙·약관·방침)와 백엔드가 공유한다. 서버 전용 코드 없음 */
export const GUARDIAN = {
  tokenTtlDays: 7,
  consentVersion: "2026-12-v1",
  resendMinIntervalMinutes: 60,
  resendMaxTotal: 5,
  /** 동의 없이 이 일수가 지나면 계정·데이터 파기 (purgeUnconsentedMinors, 개인정보 최소 보유) */
  purgeAfterDays: 30,
} as const;
