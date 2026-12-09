/** 로그인 시도 제한 규칙 (순수). 15분 창에서 이메일당 실패 5회, IP당 실패 20회면 차단 */
export const LOGIN_WINDOW_MS = 15 * 60 * 1000;
export const MAX_FAILS_PER_EMAIL = 5;
export const MAX_FAILS_PER_IP = 20;

export function isLoginBlocked(failsForEmail: number, failsForIp: number): boolean {
  return failsForEmail >= MAX_FAILS_PER_EMAIL || failsForIp >= MAX_FAILS_PER_IP;
}
