import { describe, expect, it } from "vitest";
import { buildCalibrationPoints, buildHistoryGeometry, diagonalLine, historyYMax, HISTORY_BOX, CALIB_BOX } from "./accuracy";

describe("historyYMax", () => {
  it("최소 0.5, 데이터가 크면 0.05 단위로 올림", () => {
    expect(historyYMax([0.1, 0.2])).toBe(0.5);
    expect(historyYMax([0.62])).toBe(0.65);
    expect(historyYMax([])).toBe(0.5);
  });
});

describe("buildHistoryGeometry", () => {
  it("2건 미만이면 선 없음", () => {
    expect(buildHistoryGeometry([0.2]).path).toBe("");
    expect(buildHistoryGeometry([]).last).toBeNull();
  });
  it("값이 낮을수록 아래(y 큼), x 는 순서대로 증가, 기준선 0.25 는 중간", () => {
    const g = buildHistoryGeometry([0.4, 0.1]);
    expect(g.dots[0].x).toBe(HISTORY_BOX.left);
    expect(g.dots[1].x).toBe(HISTORY_BOX.width - HISTORY_BOX.right);
    expect(g.dots[1].y).toBeGreaterThan(g.dots[0].y);
    expect(g.baselineY).toBeCloseTo(HISTORY_BOX.top + (HISTORY_BOX.height - HISTORY_BOX.top - HISTORY_BOX.bottom) / 2, 1);
    expect(g.path.startsWith("M")).toBe(true);
    expect(g.last?.value).toBe(0.1);
  });
  it("범위 밖 값도 박스 안에 고정", () => {
    const g = buildHistoryGeometry([-1, 5]);
    for (const d of g.dots) { expect(d.y).toBeGreaterThanOrEqual(HISTORY_BOX.top); expect(d.y).toBeLessThanOrEqual(HISTORY_BOX.height - HISTORY_BOX.bottom); }
  });
});

describe("buildCalibrationPoints", () => {
  const bins = [
    { bin: 1, label: "11~20%", forecasts: 2, meanForecast: 0.15, observedRate: 0 },
    { bin: 7, label: "71~80%", forecasts: 9, meanForecast: 0.75, observedRate: 1 },
  ];
  it("3건 미만은 faded, 100% 는 위쪽", () => {
    const [a, b] = buildCalibrationPoints(bins);
    expect(a.faded).toBe(true);
    expect(b.faded).toBe(false);
    expect(b.y).toBe(CALIB_BOX.top);
    expect(a.y).toBe(CALIB_BOX.height - CALIB_BOX.bottom);
    expect(b.x).toBeGreaterThan(a.x);
  });
  it("대각선은 좌하→우상", () => {
    const d = diagonalLine();
    expect(d.y1).toBeGreaterThan(d.y2);
    expect(d.x2).toBeGreaterThan(d.x1);
  });
});
