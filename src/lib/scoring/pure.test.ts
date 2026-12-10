import { describe, expect, it } from "vitest";
import {
  aggregate, brier, eliteWeightFromStats, kstMonthRange, rankRows, timeWeightedBrier,
} from "./pure";

const H = 3600_000;
const T0 = Date.UTC(2026, 0, 1);
const at = (h: number) => new Date(T0 + h * H);
const close = at(10);

describe("brier", () => {
  it("손계산 값", () => {
    expect(brier(0.7, true)).toBeCloseTo(0.09, 12);
    expect(brier(0.7, false)).toBeCloseTo(0.49, 12);
    expect(brier(0.5, true)).toBe(0.25);
    expect(brier(1, true)).toBe(0);
    expect(brier(1, false)).toBe(1);
  });
  it("범위 밖/NaN 은 RangeError", () => {
    expect(() => brier(1.1, true)).toThrow(RangeError);
    expect(() => brier(-0.1, true)).toThrow(RangeError);
    expect(() => brier(NaN, true)).toThrow(RangeError);
  });
});

describe("timeWeightedBrier", () => {
  it("예측 1개면 단순 브라이어와 같다", () => {
    expect(timeWeightedBrier([{ probability: 70, createdAt: at(2) }], true, close)).toBeCloseTo(0.09, 12);
  });
  it("유지 시간 가중평균: 5h@60, 5h@90, YES → (0.16*5+0.01*5)/10", () => {
    const h = [{ probability: 60, createdAt: at(0) }, { probability: 90, createdAt: at(5) }];
    expect(timeWeightedBrier(h, true, close)).toBeCloseTo(0.085, 12);
  });
  it("가중이 불균등: 2h@20, 8h@80, NO → (0.04*2+0.64*8)/10", () => {
    const h = [{ probability: 20, createdAt: at(0) }, { probability: 80, createdAt: at(2) }];
    expect(timeWeightedBrier(h, false, close)).toBeCloseTo((0.04 * 2 + 0.64 * 8) / 10, 12);
  });
  it("첫 예측 이전 구간은 계산에 포함되지 않는다", () => {
    // 첫 예측이 8h 시점이어도 8h~10h 구간만 보므로 p=80 YES → 0.04
    expect(timeWeightedBrier([{ probability: 80, createdAt: at(8) }], true, close)).toBeCloseTo(0.04, 12);
  });
  it("마감 후 예측은 무시", () => {
    const base = [{ probability: 60, createdAt: at(0) }, { probability: 90, createdAt: at(5) }];
    const withLate = [...base, { probability: 1, createdAt: at(12) }];
    expect(timeWeightedBrier(withLate, true, close)).toBeCloseTo(0.085, 12);
  });
  it("마감 시각 정각의 예측도 무시", () => {
    const h = [{ probability: 60, createdAt: at(0) }, { probability: 1, createdAt: close }];
    expect(timeWeightedBrier(h, true, close)).toBeCloseTo(0.16, 12);
  });
  it("빈 이력은 RangeError", () => {
    expect(() => timeWeightedBrier([], true, close)).toThrow(RangeError);
  });
  it("첫 예측이 마감 이후면 RangeError", () => {
    expect(() => timeWeightedBrier([{ probability: 50, createdAt: at(11) }], true, close)).toThrow(RangeError);
  });
  it("동일 시각 예측은 마지막 것만 유효", () => {
    const h = [
      { probability: 60, createdAt: at(0) },
      { probability: 10, createdAt: at(5) },
      { probability: 90, createdAt: at(5) },
    ];
    expect(timeWeightedBrier(h, true, close)).toBeCloseTo(0.085, 12);
  });
  it("정렬되지 않은 입력도 시간순으로 처리", () => {
    const h = [{ probability: 90, createdAt: at(5) }, { probability: 60, createdAt: at(0) }];
    expect(timeWeightedBrier(h, true, close)).toBeCloseTo(0.085, 12);
  });
  it("결과는 0~1", () => {
    const h = [{ probability: 1, createdAt: at(0) }, { probability: 99, createdAt: at(3) }];
    const v = timeWeightedBrier(h, true, close);
    expect(v).toBeGreaterThanOrEqual(0);
    expect(v).toBeLessThanOrEqual(1);
  });
});

describe("aggregate", () => {
  const cur = [
    { userId: "a", probability: 20 },
    { userId: "b", probability: 60 },
    { userId: "c", probability: 80 },
  ];
  it("평균과 정예 가중평균", () => {
    const r = aggregate(cur, new Map([["a", 0.1], ["b", 0], ["c", 0.3]]));
    expect(r.mean).toBeCloseTo(160 / 300, 12);
    expect(r.elite).toBeCloseTo(0.65, 12); // (0.1*20+0.3*80)/0.4 = 65
    expect(r.forecasterCount).toBe(3);
  });
  it("가중치 전부 0 또는 없음 → elite null", () => {
    expect(aggregate(cur, new Map([["a", 0], ["b", 0], ["c", 0]])).elite).toBeNull();
    expect(aggregate(cur, new Map()).elite).toBeNull();
  });
  it("예측자 0명", () => {
    expect(aggregate([], new Map())).toEqual({ mean: 0.5, elite: null, forecasterCount: 0 });
  });
  it("같은 사용자 중복이면 뒤쪽(최신)만 사용", () => {
    const r = aggregate([{ userId: "a", probability: 10 }, { userId: "a", probability: 30 }], new Map());
    expect(r.mean).toBeCloseTo(0.3, 12);
    expect(r.forecasterCount).toBe(1);
  });
  it("가중치 없는 사용자는 평균에는 포함, 정예에서는 제외", () => {
    const r = aggregate(cur, new Map([["c", 0.2]]));
    expect(r.elite).toBeCloseTo(0.8, 12);
    expect(r.mean).toBeCloseTo(160 / 300, 12);
  });
  it("음수·NaN 가중치는 무시", () => {
    const r = aggregate(cur, new Map([["a", -1], ["b", NaN], ["c", 0.5]]));
    expect(r.elite).toBeCloseTo(0.8, 12);
  });
});

describe("eliteWeightFromStats", () => {
  it("5개 미만은 0", () => expect(eliteWeightFromStats(0.1, 4)).toBe(0));
  it("0.25 - 평균", () => expect(eliteWeightFromStats(0.2, 5)).toBeCloseTo(0.05, 12));
  it("0.25 이상이면 0", () => {
    expect(eliteWeightFromStats(0.25, 9)).toBe(0);
    expect(eliteWeightFromStats(0.4, 9)).toBe(0);
  });
});

describe("kstMonthRange", () => {
  it("KST 월 경계를 UTC 로 변환", () => {
    const { start, end } = kstMonthRange("2026-03");
    expect(start.toISOString()).toBe("2026-02-28T15:00:00.000Z");
    expect(end.toISOString()).toBe("2026-03-31T15:00:00.000Z");
  });
  it("연말 롤오버", () => {
    const { start, end } = kstMonthRange("2026-12");
    expect(start.toISOString()).toBe("2026-11-30T15:00:00.000Z");
    expect(end.toISOString()).toBe("2026-12-31T15:00:00.000Z");
  });
  it("잘못된 형식", () => {
    for (const bad of ["2026-13", "2026-00", "2026-3", "202603", "", "2026-03-01"]) {
      expect(() => kstMonthRange(bad)).toThrow(RangeError);
    }
  });
});

describe("rankRows", () => {
  it("브라이어 오름차순, 동점은 같은 순위 후 건너뜀", () => {
    const rows = [
      { userId: "d", meanBrier: 0.3, questionsScored: 5 },
      { userId: "b", meanBrier: 0.1, questionsScored: 5 },
      { userId: "a", meanBrier: 0.1, questionsScored: 8 },
      { userId: "c", meanBrier: 0.2, questionsScored: 5 },
    ];
    const r = rankRows(rows);
    expect(r.map((x) => [x.userId, x.rank])).toEqual([["a", 1], ["b", 1], ["c", 3], ["d", 4]]);
  });
  it("부동소수 잡음(1e-12)은 동점", () => {
    const r = rankRows([
      { userId: "a", meanBrier: 0.1, questionsScored: 5 },
      { userId: "b", meanBrier: 0.1 + 1e-12, questionsScored: 5 },
    ]);
    expect(r.map((x) => x.rank)).toEqual([1, 1]);
  });
  it("빈 배열", () => expect(rankRows([])).toEqual([]));
});

import {
  buildCalibrationBins, calibrationBinIndex, calibrationBinLabel, cumulativeMeans,
} from "./pure";

describe("보정 구간·누적 평균 (3차)", () => {
  it("구간 경계 매핑", () => {
    const map = [[1, 0], [10, 0], [11, 1], [50, 4], [51, 5], [90, 8], [91, 9], [99, 9]];
    for (const [p, b] of map) expect(calibrationBinIndex(p)).toBe(b);
    expect(() => calibrationBinIndex(0)).toThrow(RangeError);
    expect(() => calibrationBinIndex(100)).toThrow(RangeError);
    expect(() => calibrationBinIndex(5.5)).toThrow(RangeError);
  });
  it("라벨", () => {
    expect(calibrationBinLabel(0)).toBe("1–10%");
    expect(calibrationBinLabel(4)).toBe("41–50%");
    expect(calibrationBinLabel(9)).toBe("91–99%");
    expect(() => calibrationBinLabel(10)).toThrow(RangeError);
  });
  it("구간 집계: 빈 구간 제외, 평균·비율", () => {
    const bins = buildCalibrationBins([
      { probability: 70, outcome: true }, { probability: 62, outcome: false }, { probability: 65, outcome: true },
      { probability: 5, outcome: false },
    ]);
    expect(bins.map((b) => b.bin)).toEqual([0, 6]);
    expect(bins[0]).toEqual({ bin: 0, label: "1–10%", forecasts: 1, meanForecast: 0.05, observedRate: 0 });
    expect(bins[1].forecasts).toBe(3);
    expect(bins[1].meanForecast).toBeCloseTo((70 + 62 + 65) / 300, 12);
    expect(bins[1].observedRate).toBeCloseTo(2 / 3, 12);
  });
  it("빈 입력은 []", () => expect(buildCalibrationBins([])).toEqual([]));
  it("누적 평균", () => {
    expect(cumulativeMeans([])).toEqual([]);
    const c = cumulativeMeans([0.4, 0.2, 0.0]);
    expect(c[0]).toBeCloseTo(0.4, 12); expect(c[1]).toBeCloseTo(0.3, 12); expect(c[2]).toBeCloseTo(0.2, 12);
  });
});
