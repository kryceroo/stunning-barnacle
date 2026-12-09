import { afterAll, describe, expect, it } from "vitest";

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://forecast:forecast@localhost:5432/forecast_test";
const fx = await import("@/lib/scoring/test-fixtures");
const svc = await import("./index");

afterAll(async () => { await fx.cleanup(); });

describe("벤치마크 DB", () => {
  it("검증·질문 존재 확인·목록 정렬·마감 직전 값", async () => {
    const user = await fx.makeUser();
    const closeAt = new Date(Date.now() - 2 * fx.DAY);
    const q = await fx.makeQuestion({ closeAt, status: "closed" });
    const t = (h: number) => new Date(closeAt.getTime() + h * fx.HOUR);
    const base = { questionId: q.id, createdBy: user.id };

    expect((await svc.addBenchmark({ ...base, source: "A", probability: 1.5, observedAt: t(-1) })).ok).toBe(false);
    expect((await svc.addBenchmark({ ...base, questionId: "00000000-0000-4000-8000-000000000000", source: "A", probability: 0.5, observedAt: t(-1) })).ok).toBe(false);

    await svc.addBenchmark({ ...base, source: "A", probability: 0.3, observedAt: t(-10) });
    await svc.addBenchmark({ ...base, source: "A", probability: 0.6, observedAt: t(-1) });
    await svc.addBenchmark({ ...base, source: "A", probability: 0.9, observedAt: t(1) }); // 마감 후
    const b = await svc.addBenchmark({ ...base, source: "B", probability: 0.2, observedAt: t(-5) });
    await svc.addBenchmark({ ...base, source: "C", probability: 0.99, observedAt: t(2) }); // 마감 후만 → 제외

    const list = await svc.listBenchmarks(q.id);
    expect(list).toHaveLength(5);
    expect(list.map((x) => x.observedAt.getTime())).toEqual([...list.map((x) => x.observedAt.getTime())].sort((x, y) => x - y));

    const closing = (await svc.getClosingBenchmarks([q.id])).sort((x, y) => x.source.localeCompare(y.source));
    expect(closing.map((c) => [c.source, c.probability])).toEqual([["A", 0.6], ["B", 0.2]]);

    if (b.ok) await svc.deleteBenchmark(b.id);
    expect((await svc.getClosingBenchmarks([q.id])).map((c) => c.source)).toEqual(["A"]);
    expect(await svc.getClosingBenchmarks([])).toEqual([]);
  });
});
