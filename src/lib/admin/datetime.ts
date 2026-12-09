/** KST(Asia/Seoul, UTC+9, 서머타임 없음) 기준 날짜 입력·표시 헬퍼 — 순수 함수 */
const KST_OFFSET_MS = 9 * 3600 * 1000;

/** `<input type="datetime-local">` 값("YYYY-MM-DDTHH:mm")을 KST 로 해석해 Date 로. 잘못되면 null */
export function parseKstLocal(s: string | null | undefined): Date | null {
  if (!s) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})$/.exec(s.trim());
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  const ms = Date.UTC(y, mo - 1, d, h, mi) - KST_OFFSET_MS;
  const date = new Date(ms);
  // 2월 30일 같은 값 거르기
  const back = new Date(ms + KST_OFFSET_MS);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) return null;
  return date;
}

/** Date → datetime-local 입력용 문자열 (KST) */
export function toKstLocalInput(d: Date): string {
  return new Date(d.getTime() + KST_OFFSET_MS).toISOString().slice(0, 16);
}

/** 화면 표시용: "2026-12-09 10:00" (KST) */
export function formatKst(d: Date | null | undefined): string {
  if (!d) return "-";
  return toKstLocalInput(d).replace("T", " ");
}

export function isUuid(s: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
}
