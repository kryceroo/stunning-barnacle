/** 이의제기 순수 로직 */
export const DISPUTE_WINDOW_MS = 48 * 3600 * 1000;
export const DISPUTE_MIN_LEN = 10;
export const DISPUTE_MAX_LEN = 1000;

export function disputeDeadline(resolvedAt: Date): Date {
  return new Date(resolvedAt.getTime() + DISPUTE_WINDOW_MS);
}

/** 판정 후 48시간 이내(경계 포함)인가 */
export function isWithinDisputeWindow(resolvedAt: Date, now: Date = new Date()): boolean {
  return now.getTime() <= disputeDeadline(resolvedAt).getTime() && now.getTime() >= resolvedAt.getTime();
}

/** 본문 검증. 문제 없으면 null (공백 제거 후 길이 기준) */
export function validateDisputeBody(body: string): string | null {
  const len = body.trim().length;
  if (len < DISPUTE_MIN_LEN) return `이의제기 내용은 ${DISPUTE_MIN_LEN}자 이상 입력하세요`;
  if (len > DISPUTE_MAX_LEN) return `이의제기 내용은 ${DISPUTE_MAX_LEN}자 이하로 입력하세요`;
  return null;
}
