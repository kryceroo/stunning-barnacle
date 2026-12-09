/** 정확도 기록 계산 — 순수 함수 */
export type Snap = { mean: number; elite: number | null; createdAt: Date };
export type ResolvedInput = { closeAt: Date; outcome: boolean; snapshots: Snap[] };

/** 마감 직전(closeAt 이하 가장 최근) 스냅샷. 없으면 null — 마감 후 스냅샷은 쓰지 않는다 */
export function snapshotBeforeClose(snaps: Snap[], closeAt: Date): Snap | null {
  let best: Snap | null = null;
  for (const s of snaps) {
    if (s.createdAt.getTime() <= closeAt.getTime() && (!best || s.createdAt > best.createdAt)) best = s;
  }
  return best;
}

export type CalibrationBin = { lo: number; hi: number; count: number; yes: number; yesRate: number | null };

export type AccuracyReport = {
  questions: number;
  meanBrier: number | null;
  eliteBrier: number | null;
  eliteQuestions: number;
  /** 같은 질문 집합(정예 존재)에서 평균 예측의 브라이어 — 정예와 공정 비교용 */
  meanBrierOnEliteSet: number | null;
  bins: CalibrationBin[];
};

const sq = (p: number, o: boolean) => (p - (o ? 1 : 0)) ** 2;
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export function binIndex(p: number): number {
  return Math.min(9, Math.max(0, Math.floor(p * 10)));
}

export function computeAccuracy(items: ResolvedInput[]): AccuracyReport {
  const meanB: number[] = [];
  const eliteB: number[] = [];
  const meanOnElite: number[] = [];
  const bins: CalibrationBin[] = Array.from({ length: 10 }, (_, i) => ({ lo: i * 10, hi: i * 10 + 10, count: 0, yes: 0, yesRate: null }));
  for (const it of items) {
    const s = snapshotBeforeClose(it.snapshots, it.closeAt);
    if (!s) continue;
    meanB.push(sq(s.mean, it.outcome));
    const b = bins[binIndex(s.mean)];
    b.count++;
    if (it.outcome) b.yes++;
    if (s.elite !== null) {
      eliteB.push(sq(s.elite, it.outcome));
      meanOnElite.push(sq(s.mean, it.outcome));
    }
  }
  for (const b of bins) b.yesRate = b.count ? b.yes / b.count : null;
  return {
    questions: meanB.length,
    meanBrier: avg(meanB),
    eliteBrier: avg(eliteB),
    eliteQuestions: eliteB.length,
    meanBrierOnEliteSet: avg(meanOnElite),
    bins,
  };
}
