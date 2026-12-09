import { describe, expect, it } from "vitest";
import { buildSeries, makeLayout, pct, stepPath, xScale, yScale, formatDate } from "./geometry";

const l = makeLayout(200, false);

describe("chart geometry", () => {
  it("yScale: 0% 는 아래, 100% 는 위, 범위 밖은 클램프", () => {
    expect(yScale(1, l)).toBe(l.top);
    expect(yScale(0, l)).toBe(l.height - l.bottom);
    expect(yScale(2, l)).toBe(l.top);
    expect(yScale(0.5, l)).toBeCloseTo((l.top + l.height - l.bottom) / 2);
  });
  it("xScale: 도메인 양 끝이 플롯 영역 양 끝", () => {
    expect(xScale(0, [0, 10], l)).toBe(l.left);
    expect(xScale(10, [0, 10], l)).toBe(l.width - l.right);
  });
  it("stepPath: 수평 후 수직", () => {
    expect(stepPath([{ x: 0, y: 10 }, { x: 5, y: 20 }, { x: 9, y: 5 }])).toBe("M0 10 H5 V20 H9 V5");
  });
  it("stepPath: null 은 끊고 다시 M 으로 시작", () => {
    expect(stepPath([{ x: 0, y: 1 }, { x: 1, y: null }, { x: 2, y: 3 }, { x: 3, y: 4 }])).toBe("M0 1 M2 3 H3 V4");
  });
  it("buildSeries: 빈 입력", () => {
    const s = buildSeries([], l);
    expect(s.last).toBeNull();
    expect(s.mean).toBe("");
  });
  it("buildSeries: 정렬·마지막 값·정예 null", () => {
    const s = buildSeries([
      { t: new Date(2000), mean: 0.6, elite: null },
      { t: new Date(1000), mean: 0.4, elite: 0.5 },
    ], l);
    expect(s.last?.mean).toBe(0.6);
    expect(s.lastElite).toBeNull();
    expect(s.mean.startsWith("M")).toBe(true);
  });
  it("pct / formatDate(KST)", () => {
    expect(pct(0.456)).toBe("46%");
    expect(formatDate(Date.UTC(2026, 11, 8, 16))).toBe("12/9");
  });
});
