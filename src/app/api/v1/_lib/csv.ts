/** B2B 일괄 내보내기 CSV 직렬화 — 순수 함수. 개인 식별 정보는 어떤 열에도 없다 */
export type ExportRow = {
  slug: string;
  title: string;
  category: string;
  closeAt: Date;
  resolvedAt: Date | null;
  outcome: boolean;
  closingMean: number | null;
  closingElite: number | null;
};

export const EXPORT_HEADER = [
  "slug", "title", "category", "close_at", "resolved_at", "outcome",
  "closing_mean", "closing_elite", "mean_brier_of_crowd", "elite_brier",
] as const;

/** 엑셀 등에서 수식으로 해석되는 접두 문자(=, +, -, @, 탭, CR)를 무력화하고 RFC 4180 따옴표 처리 */
export function csvEscape(value: string): string {
  let v = value;
  if (/^[=+\-@\t\r]/.test(v)) v = `'${v}`;
  return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

export const brierOf = (p: number, outcome: boolean) => (p - (outcome ? 1 : 0)) ** 2;
const num = (x: number | null) => (x === null ? "" : String(x));
const round6 = (x: number) => Math.round(x * 1e6) / 1e6;

export function exportRowToCsv(r: ExportRow): string {
  return [
    csvEscape(r.slug),
    csvEscape(r.title),
    csvEscape(r.category),
    r.closeAt.toISOString(),
    r.resolvedAt ? r.resolvedAt.toISOString() : "",
    r.outcome ? "yes" : "no",
    num(r.closingMean),
    num(r.closingElite),
    r.closingMean === null ? "" : String(round6(brierOf(r.closingMean, r.outcome))),
    r.closingElite === null ? "" : String(round6(brierOf(r.closingElite, r.outcome))),
  ].join(",") + "\r\n";
}

export const exportHeaderLine = () => EXPORT_HEADER.join(",") + "\r\n";
