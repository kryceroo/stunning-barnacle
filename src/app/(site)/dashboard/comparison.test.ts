import { describe, expect, it } from "vitest";
import { buildComparison, compareSources, type ComparisonQuestion } from "./comparison";

const close = new Date("2026-12-01T00:00:00Z");
const before = new Date("2026-11-30T00:00:00Z");
const after = new Date("2026-12-02T00:00:00Z");
const q = (questionId: string, outcome: boolean, mean: number, elite: number | null): ComparisonQuestion => ({
  questionId, closeAt: close, outcome, snapshots: [{ mean, elite, createdAt: before }],
});

describe("compareSources", () => {
  it("같은 질문 집합에서 출처별 브라이어", () => {
    const qs = [q("a", true, 0.8, 0.9), q("b", false, 0.4, null), q("c", true, 0.5, 0.5)];
    const r = compareSources(qs, [
      { questionId: "a", source: "Polymarket", probability: 0.6 },
      { questionId: "b", source: "Polymarket", probability: 0.2 },
      { questionId: "c", source: "Kalshi", probability: 1 },
    ]);
    const pm = r.find((x) => x.source === "Polymarket")!;
    expect(pm.questions).toBe(2);
    expect(pm.benchmarkBrier).toBeCloseTo((0.16 + 0.04) / 2);
    expect(pm.meanBrier).toBeCloseTo((0.04 + 0.16) / 2);
    expect(pm.eliteQuestions).toBe(1);
    expect(pm.eliteBrier).toBeCloseTo(0.01);
    expect(pm.benchmarkBrierOnEliteSet).toBeCloseTo(0.16);
    expect(pm.meanBrierOnEliteSet).toBeCloseTo(0.04);
    expect(r[0].source).toBe("Polymarket"); // 질문 수 내림차순
  });
  it("우리 스냅샷이 마감 후뿐이거나 미판정 질문은 제외", () => {
    const late: ComparisonQuestion = { questionId: "x", closeAt: close, outcome: true, snapshots: [{ mean: 0.9, elite: null, createdAt: after }] };
    const r = compareSources([late], [
      { questionId: "x", source: "S", probability: 0.5 },
      { questionId: "unknown", source: "S", probability: 0.5 },
    ]);
    expect(r).toEqual([]);
  });
  it("정예가 하나도 없으면 정예 칸 null", () => {
    const [s] = compareSources([q("a", true, 0.7, null)], [{ questionId: "a", source: "S", probability: 0.5 }]);
    expect(s.eliteQuestions).toBe(0);
    expect(s.eliteBrier).toBeNull();
    expect(s.benchmarkBrierOnEliteSet).toBeNull();
  });
  it("비교 데이터 없음", () => expect(compareSources([q("a", true, 0.7, null)], [])).toEqual([]));
});

describe("buildComparison", () => {
  it("우리 정확도와 함께 반환", () => {
    const r = buildComparison([q("a", true, 0.8, 0.9)], [{ questionId: "a", source: "S", probability: 0.5 }]);
    expect(r.resolvedQuestions).toBe(1);
    expect(r.ours.questions).toBe(1);
    expect(r.sources).toHaveLength(1);
  });
});
