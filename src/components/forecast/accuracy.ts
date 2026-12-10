/** 개인 정확도 그래프 좌표 계산 — 순수 함수 (테스트 대상). 라이브러리 없이 SVG 로 그린다. */

export type Box = { width: number; height: number; left: number; right: number; top: number; bottom: number };

export const HISTORY_BOX: Box = { width: 560, height: 220, left: 40, right: 56, top: 12, bottom: 28 };
export const CALIB_BOX: Box = { width: 320, height: 320, left: 40, right: 16, top: 12, bottom: 36 };

const r2 = (n: number) => Math.round(n * 100) / 100;

/** 이력 그래프 y 축 상한: 0.5 이상이며 데이터 최댓값을 덮는 0.05 단위 */
export function historyYMax(values: number[]): number {
  const max = Math.max(0.5, ...values.filter((v) => Number.isFinite(v)));
  return Math.ceil(max * 20) / 20;
}

export type HistoryGeometry = {
  path: string;
  dots: { x: number; y: number; value: number; index: number }[];
  baselineY: number;
  yMax: number;
  last: { x: number; y: number; value: number } | null;
};

/** x = 판정 순서(0..n-1), y = 누적 평균 브라이어(값이 클수록 위쪽, 0 이 아래). 2건 미만이면 path 는 빈 문자열 */
export function buildHistoryGeometry(values: number[], box: Box = HISTORY_BOX): HistoryGeometry {
  const yMax = historyYMax(values);
  const innerW = box.width - box.left - box.right;
  const innerH = box.height - box.top - box.bottom;
  const y = (v: number) => r2(box.top + (1 - Math.min(Math.max(v, 0), yMax) / yMax) * innerH);
  const x = (i: number) => r2(box.left + (values.length <= 1 ? innerW / 2 : (i / (values.length - 1)) * innerW));
  const dots = values.map((value, index) => ({ x: x(index), y: y(value), value, index }));
  const path = values.length < 2 ? "" : dots.map((d, i) => `${i === 0 ? "M" : "L"}${d.x} ${d.y}`).join(" ");
  return { path, dots, baselineY: y(0.25), yMax, last: dots.length ? dots[dots.length - 1] : null };
}

export type CalibInput = { bin: number; label: string; forecasts: number; meanForecast: number; observedRate: number };
export type CalibPoint = CalibInput & { x: number; y: number; faded: boolean; radius: number };

export const MIN_BIN_COUNT = 3;

/** x = 평균 예측확률, y = 실제 YES 비율(0~1, 위가 100%). 건수 < 3 은 faded */
export function buildCalibrationPoints(bins: CalibInput[], box: Box = CALIB_BOX): CalibPoint[] {
  const innerW = box.width - box.left - box.right;
  const innerH = box.height - box.top - box.bottom;
  const c = (v: number) => Math.min(1, Math.max(0, v));
  return bins.map((b) => ({
    ...b,
    x: r2(box.left + c(b.meanForecast) * innerW),
    y: r2(box.top + (1 - c(b.observedRate)) * innerH),
    faded: b.forecasts < MIN_BIN_COUNT,
    radius: Math.min(9, 3 + Math.sqrt(Math.max(0, b.forecasts))),
  }));
}

/** 완벽한 보정 대각선 (0,0)→(1,1) 의 양 끝 좌표 */
export function diagonalLine(box: Box = CALIB_BOX) {
  const innerW = box.width - box.left - box.right;
  const innerH = box.height - box.top - box.bottom;
  return { x1: box.left, y1: box.top + innerH, x2: box.left + innerW, y2: box.top };
}
