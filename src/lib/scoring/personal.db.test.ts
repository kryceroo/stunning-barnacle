import { afterAll, describe, expect, it } from "vitest";

const fx = await import("./test-fixtures");
const scoring = await import("@/lib/scoring");
const { db, schema, HOUR, makeUser, makeQuestion, addForecast } = fx;

afterAll(fx.cleanup);

async function resolvedQ(base: Date, outcome: boolean, resolvedAt: Date) {
  return makeQuestion({
    status: "resolved", outcome, openAt: base, closeAt: new Date(base.getTime() + 10 * HOUR),
    resolveBy: new Date(base.getTime() + 20 * HOUR), resolvedAt,
  });
}

describe("getUserCalibration", () => {
  it("마감 직전 최종 예측만 구간별로 집계한다", async () => {
    const base = new Date("2002-01-10T00:00:00Z");
    const u = await makeUser();
    const other = await makeUser();
    // q1: 최종 70(YES) / 앞선 예측 10 은 무시, 마감 후 예측 1 도 무시
    const q1 = await resolvedQ(base, true, new Date("2002-01-12T00:00:00Z"));
    await addForecast(q1.id, u.id, 10, new Date(base.getTime() + HOUR));
    await addForecast(q1.id, u.id, 70, new Date(base.getTime() + 5 * HOUR));
    await addForecast(q1.id, u.id, 1, new Date(base.getTime() + 11 * HOUR));
    // q2: 최종 62(NO)
    const q2 = await resolvedQ(base, false, new Date("2002-01-13T00:00:00Z"));
    await addForecast(q2.id, u.id, 62, new Date(base.getTime() + 2 * HOUR));
    // q3: 최종 5(NO)
    const q3 = await resolvedQ(base, false, new Date("2002-01-14T00:00:00Z"));
    await addForecast(q3.id, u.id, 5, new Date(base.getTime() + 2 * HOUR));
    // q4: 마감 후 예측뿐 → 제외 / q5: 미판정 → 제외 / q6: 무효 → 제외
    const q4 = await resolvedQ(base, true, new Date("2002-01-15T00:00:00Z"));
    await addForecast(q4.id, u.id, 99, new Date(base.getTime() + 11 * HOUR));
    const q5 = await makeQuestion({ status: "closed", openAt: base, closeAt: new Date(base.getTime() + 10 * HOUR) });
    await addForecast(q5.id, u.id, 50, new Date(base.getTime() + HOUR));
    const q6 = await makeQuestion({ status: "annulled", openAt: base, closeAt: new Date(base.getTime() + 10 * HOUR) });
    await addForecast(q6.id, u.id, 50, new Date(base.getTime() + HOUR));
    // 다른 사용자 예측은 영향 없음
    await addForecast(q1.id, other.id, 30, new Date(base.getTime() + HOUR));

    const bins = await scoring.getUserCalibration(u.id);
    expect(bins.map((b) => b.bin)).toEqual([0, 6]);
    expect(bins[0]).toMatchObject({ label: "1–10%", forecasts: 1, observedRate: 0 });
    expect(bins[0].meanForecast).toBeCloseTo(0.05, 6);
    expect(bins[1]).toMatchObject({ label: "61–70%", forecasts: 2 });
    expect(bins[1].meanForecast).toBeCloseTo(0.66, 6);
    expect(bins[1].observedRate).toBeCloseTo(0.5, 6);
  });

  it("판정 질문이 없으면 []", async () => {
    const u = await makeUser();
    expect(await scoring.getUserCalibration(u.id)).toEqual([]);
  });
});

describe("getUserScoreHistory", () => {
  it("resolvedAt 오름차순, 누적 평균은 전체 이력 기준, limit 은 최근 N건", async () => {
    const u = await makeUser();
    const base = new Date("2003-03-01T00:00:00Z");
    const briers = [0.4, 0.2, 0.0, 0.6];
    // 일부러 삽입 순서를 섞는다 (판정 시각: day index)
    const order = [2, 0, 3, 1];
    const qs: string[] = [];
    for (const i of order) {
      const q = await resolvedQ(base, true, new Date(base.getTime() + (i + 1) * 24 * HOUR));
      qs[i] = q.id;
      await db.insert(schema.questionScores).values({ questionId: q.id, userId: u.id, brier: briers[i], forecastCount: 1 });
    }
    // 무효 질문의 점수는 제외
    const bad = await makeQuestion({ status: "annulled", openAt: base, resolvedAt: new Date(base.getTime() + 9 * 24 * HOUR) });
    await db.insert(schema.questionScores).values({ questionId: bad.id, userId: u.id, brier: 0.9, forecastCount: 1 });

    const all = await scoring.getUserScoreHistory(u.id);
    expect(all.map((p) => p.questionId)).toEqual(qs);
    all.forEach((p, i) => expect(p.brier).toBeCloseTo(briers[i], 6));
    const expected = [0.4, 0.3, 0.2, 0.3];
    all.forEach((p, i) => expect(p.cumulativeMeanBrier).toBeCloseTo(expected[i], 6));
    expect(all[0].slug).toBeTruthy();

    const last2 = await scoring.getUserScoreHistory(u.id, 2);
    expect(last2.map((p) => p.questionId)).toEqual([qs[2], qs[3]]);
    expect(last2[0].cumulativeMeanBrier).toBeCloseTo(0.2, 6); // 잘려도 전체 기준
    expect(await scoring.getUserScoreHistory(u.id, 0)).toEqual([]);
    expect(await scoring.getUserScoreHistory((await makeUser()).id)).toEqual([]);
  });
});

describe("findSimilarQuestions (DB)", () => {
  it("draft 포함·annulled 제외·excludeId 제외", async () => {
    const { findSimilarQuestions } = await import("@/lib/questions/similar");
    const title = "가상국 의회가 2099년 제로 관세 협정을 비준할까?";
    const a = await makeQuestion({ title, status: "draft" });
    const b = await makeQuestion({ title: "가상국 의회가 2099년 제로 관세 협정을 비준할까요?", status: "open" });
    await makeQuestion({ title, status: "annulled" });
    const res = await findSimilarQuestions(title);
    const ids = res.map((r) => r.id);
    expect(ids).toContain(a.id);
    expect(ids).toContain(b.id);
    expect(res.filter((r) => r.title === title)).toHaveLength(1);
    expect(res[0].score).toBeGreaterThanOrEqual(res[res.length - 1].score);
    const ex = await findSimilarQuestions(title, { excludeId: a.id });
    expect(ex.map((r) => r.id)).not.toContain(a.id);
    expect((await findSimilarQuestions(title, { limit: 1 }))).toHaveLength(1);
  });
});
