/** 차트 좌표 계산 — 순수 함수 (테스트 대상) */
export type ChartPoint = { t: Date; mean: number; elite: number | null };

export type Layout = { width: number; height: number; left: number; right: number; top: number; bottom: number };

export function makeLayout(height: number, compact: boolean, width = 640): Layout {
  return compact
    ? { width, height, left: 4, right: 40, top: 6, bottom: 6 }
    : { width, height, left: 36, right: 48, top: 10, bottom: 24 };
}

export function timeDomain(points: ChartPoint[]): [number, number] {
  const ts = points.map((p) => p.t.getTime());
  const min = Math.min(...ts);
  const max = Math.max(...ts);
  return [min, max === min ? min + 1 : max];
}

export function xScale(t: number, domain: [number, number], l: Layout): number {
  const [a, b] = domain;
  return l.left + ((t - a) / (b - a)) * (l.width - l.left - l.right);
}

/** p: 0~1 → y 좌표 (0% 가 아래) */
export function yScale(p: number, l: Layout): number {
  const clamped = Math.min(1, Math.max(0, p));
  return l.top + (1 - clamped) * (l.height - l.top - l.bottom);
}

const r = (n: number) => Math.round(n * 100) / 100;

/** 계단형 경로. 값이 null 인 구간은 끊는다. 마지막 점 x 까지만 그린다 */
export function stepPath(
  pts: { x: number; y: number | null }[],
): string {
  let d = "";
  let prevY: number | null = null;
  let open = false;
  for (const { x, y } of pts) {
    if (y === null) { open = false; prevY = null; continue; }
    if (!open || prevY === null) d += `${d ? " " : ""}M${r(x)} ${r(y)}`;
    else d += ` H${r(x)} V${r(y)}`;
    open = true;
    prevY = y;
  }
  return d;
}

export type BuiltSeries = {
  domain: [number, number];
  mean: string;
  elite: string;
  last: { x: number; y: number; mean: number; elite: number | null } | null;
  lastElite: { x: number; y: number; value: number } | null;
};

export function buildSeries(points: ChartPoint[], l: Layout): BuiltSeries {
  if (points.length === 0) return { domain: [0, 1], mean: "", elite: "", last: null, lastElite: null };
  const sorted = [...points].sort((a, b) => a.t.getTime() - b.t.getTime());
  const domain = timeDomain(sorted);
  const meanPts = sorted.map((p) => ({ x: xScale(p.t.getTime(), domain, l), y: yScale(p.mean, l) }));
  const elitePts = sorted.map((p) => ({ x: xScale(p.t.getTime(), domain, l), y: p.elite === null ? null : yScale(p.elite, l) }));
  const lastP = sorted[sorted.length - 1];
  const lastMeanPt = meanPts[meanPts.length - 1];
  let lastElite: BuiltSeries["lastElite"] = null;
  for (let i = sorted.length - 1; i >= 0; i--) {
    const e = sorted[i].elite;
    if (e !== null && i === sorted.length - 1) { lastElite = { x: elitePts[i].x, y: elitePts[i].y as number, value: e }; }
    break;
  }
  return {
    domain,
    mean: stepPath(meanPts),
    elite: stepPath(elitePts),
    last: { x: lastMeanPt.x, y: lastMeanPt.y, mean: lastP.mean, elite: lastP.elite },
    lastElite,
  };
}

export const pct = (p: number) => `${Math.round(p * 100)}%`;

export function formatDate(ms: number): string {
  const d = new Date(ms + 9 * 3600_000); // KST
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
}
