/** 시계열 다운샘플 — 순수 함수. 구간(UTC 기준 시간/일)의 마지막 값만 남긴다 */
export type Interval = "raw" | "hour" | "day";
export const INTERVALS: readonly Interval[] = ["raw", "hour", "day"];

const UNIT_MS: Record<Exclude<Interval, "raw">, number> = { hour: 3_600_000, day: 86_400_000 };

export function isInterval(v: string): v is Interval {
  return (INTERVALS as readonly string[]).includes(v);
}

/** 입력은 시간 오름차순이어야 한다. 반환 점의 시각은 구간 경계가 아니라 그 구간 마지막 관측의 실제 시각 */
export function downsample<T extends { t: Date }>(points: T[], interval: Interval): T[] {
  if (interval === "raw") return points;
  const unit = UNIT_MS[interval];
  const out: T[] = [];
  let lastBucket: number | null = null;
  for (const p of points) {
    const bucket = Math.floor(p.t.getTime() / unit);
    if (bucket === lastBucket) out[out.length - 1] = p;
    else { out.push(p); lastBucket = bucket; }
  }
  return out;
}
