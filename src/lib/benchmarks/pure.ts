/** 비교 확률 입력 검증 — 순수 함수 */
export function validateBenchmarkInput(i: { source: string; probability: number; observedAt: Date; url?: string; note?: string }): string | null {
  const source = i.source.trim();
  if (source.length < 1 || source.length > 40) return "출처는 1~40자여야 합니다";
  if (typeof i.probability !== "number" || !Number.isFinite(i.probability) || i.probability < 0 || i.probability > 1)
    return "확률은 0~1 사이여야 합니다";
  if (!(i.observedAt instanceof Date) || Number.isNaN(i.observedAt.getTime())) return "관측 시각이 올바르지 않습니다";
  if (i.url) {
    let u: URL;
    try { u = new URL(i.url.trim()); } catch { return "URL 형식이 올바르지 않습니다"; }
    if (u.protocol !== "http:" && u.protocol !== "https:") return "URL은 http(s)만 허용됩니다";
    if (i.url.length > 500) return "URL이 너무 깁니다";
  }
  if (i.note && i.note.length > 500) return "메모는 500자 이하여야 합니다";
  return null;
}
