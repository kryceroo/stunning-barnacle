/** 표시용 순수 포맷 유틸. 확률은 0~1 실수 → 정수 %. 날짜는 KST. */

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** 0~1 → 정수 % (예: 0.634 → 63) */
export function toPercent(x: number): number {
  return Math.round(x * 100);
}

/** 0~1 → "63%" */
export function formatPercent(x: number | null | undefined): string {
  return x == null ? "–" : `${toPercent(x)}%`;
}

/** 24시간 변화 (0~1 차이) → { text: "▲ 3%p", dir: "up" | "down" | "flat" } */
export function formatChange(diff: number | null | undefined): { text: string; dir: "up" | "down" | "flat" } {
  if (diff == null) return { text: "–", dir: "flat" };
  const pp = Math.round(diff * 100);
  if (pp > 0) return { text: `▲ ${pp}%p`, dir: "up" };
  if (pp < 0) return { text: `▼ ${Math.abs(pp)}%p`, dir: "down" };
  return { text: "– 0%p", dir: "flat" };
}

/** KST 기준 "2027. 3. 31." */
export function formatDateKst(d: Date | string | number): string {
  const k = new Date(new Date(d).getTime() + KST_OFFSET_MS);
  return `${k.getUTCFullYear()}. ${k.getUTCMonth() + 1}. ${k.getUTCDate()}.`;
}

/** KST 기준 "2027. 3. 31. 14:05" */
export function formatDateTimeKst(d: Date | string | number): string {
  const k = new Date(new Date(d).getTime() + KST_OFFSET_MS);
  const hh = String(k.getUTCHours()).padStart(2, "0");
  const mm = String(k.getUTCMinutes()).padStart(2, "0");
  return `${formatDateKst(d)} ${hh}:${mm}`;
}

/** 현재 월 "YYYY-MM" (KST) */
export function currentMonthKst(now: Date = new Date()): string {
  const k = new Date(now.getTime() + KST_OFFSET_MS);
  return `${k.getUTCFullYear()}-${String(k.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** 브라이어 점수 소수 3자리 */
export function formatBrier(b: number | null | undefined): string {
  return b == null ? "–" : b.toFixed(3);
}
