import { describe, expect, it } from "vitest";
import { binIndex, computeAccuracy, snapshotBeforeClose } from "./accuracy";

const d = (n: number) => new Date(n * 1000);

describe("accuracy", () => {
  it("snapshotBeforeClose: 마감 이후 스냅샷은 무시", () => {
    const s = snapshotBeforeClose([
      { mean: 0.1, elite: null, createdAt: d(1) },
      { mean: 0.2, elite: null, createdAt: d(5) },
      { mean: 0.9, elite: null, createdAt: d(20) },
    ], d(10));
    expect(s?.mean).toBe(0.2);
    expect(snapshotBeforeClose([{ mean: 0.9, elite: null, createdAt: d(20) }], d(10))).toBeNull();
  });
  it("binIndex 경계", () => {
    expect(binIndex(0)).toBe(0);
    expect(binIndex(0.099)).toBe(0);
    expect(binIndex(0.1)).toBe(1);
    expect(binIndex(1)).toBe(9);
  });
  it("브라이어·보정", () => {
    const r = computeAccuracy([
      { closeAt: d(10), outcome: true, snapshots: [{ mean: 0.8, elite: 0.9, createdAt: d(9) }] },
      { closeAt: d(10), outcome: false, snapshots: [{ mean: 0.8, elite: null, createdAt: d(9) }] },
      { closeAt: d(10), outcome: false, snapshots: [] },
    ]);
    expect(r.questions).toBe(2);
    expect(r.meanBrier).toBeCloseTo((0.04 + 0.64) / 2);
    expect(r.eliteBrier).toBeCloseTo(0.01);
    expect(r.meanBrierOnEliteSet).toBeCloseTo(0.04);
    expect(r.bins[8]).toMatchObject({ count: 2, yes: 1, yesRate: 0.5 });
    expect(r.bins[0].yesRate).toBeNull();
  });
});
