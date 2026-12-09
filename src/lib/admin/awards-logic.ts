/** 경품 순수 로직 — 추첨 없음, 순위만 */

/**
 * 기타소득 원천징수 계산.
 *
 * 가정(보수적 기본값):
 *  - 기타소득금액 = 상금 × (1 - 필요경비율). 기본 필요경비율 0 (필요경비 미적용).
 *  - 기타소득금액이 건별 5만원 이하이면 과세최저한으로 원천징수 0.
 *  - 초과 시 기타소득세 20% + 지방소득세(소득세의 10% = 소득금액의 2%) = 22%.
 *  - 합계 10원 미만 절사.
 *
 * TODO(세무사 확인 필요): 상금에 필요경비 80% 의제를 적용할 수 있는지 여부(소득세법 시행령상
 * 적용 대상·요건)는 세무사 확인 사항이다. 확정 전에는 necessaryExpenseRate 를 0 으로 둔다.
 * 또한 상금이 건별 일정 금액 이상이면 지급명세서 제출 등 별도 의무가 있다.
 */
export function calcWithholding(
  amountKrw: number,
  opts?: { necessaryExpenseRate?: number },
): { amountKrw: number; taxableIncomeKrw: number; incomeTaxKrw: number; localTaxKrw: number; withholdingKrw: number; netKrw: number } {
  const rate = opts?.necessaryExpenseRate ?? 0;
  if (!Number.isFinite(amountKrw) || amountKrw < 0) throw new Error("금액이 올바르지 않습니다");
  if (!Number.isFinite(rate) || rate < 0 || rate > 1) throw new Error("필요경비율은 0~1 이어야 합니다");
  const amount = Math.floor(amountKrw);
  const taxable = Math.floor(Math.round(amount * (1 - rate) * 100) / 100);
  if (taxable <= 50_000) {
    return { amountKrw: amount, taxableIncomeKrw: taxable, incomeTaxKrw: 0, localTaxKrw: 0, withholdingKrw: 0, netKrw: amount };
  }
  const floor10 = (n: number) => Math.floor(n / 10) * 10;
  const total = floor10((taxable * 22) / 100);
  const incomeTax = floor10((taxable * 20) / 100);
  return {
    amountKrw: amount, taxableIncomeKrw: taxable, incomeTaxKrw: incomeTax,
    localTaxKrw: total - incomeTax, withholdingKrw: total, netKrw: amount - total,
  };
}

/** 리더보드 순서대로 제외 대상을 건너뛰며 상금표 순위에 배정 (추첨 없음) */
export function assignPrizes<T extends { userId: string }>(
  leaderboard: T[], prizeTable: number[], excluded: Set<string>,
): { rank: number; amountKrw: number; row: T }[] {
  const out: { rank: number; amountKrw: number; row: T }[] = [];
  for (const row of leaderboard) {
    if (out.length >= prizeTable.length) break;
    if (excluded.has(row.userId)) continue;
    out.push({ rank: out.length + 1, amountKrw: prizeTable[out.length], row });
  }
  return out;
}

/** "100000, 50000, 30000" → [100000,50000,30000]. 잘못되면 null */
export function parsePrizeTable(s: string): number[] | null {
  const parts = s.split(/[,\s]+/).filter(Boolean);
  if (parts.length === 0 || parts.length > 100) return null;
  const nums = parts.map((p) => Number(p.replace(/_/g, "")));
  if (nums.some((n) => !Number.isInteger(n) || n <= 0)) return null;
  return nums;
}
