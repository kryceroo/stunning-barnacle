import { afterAll, describe, expect, it, vi } from "vitest";

// 팀원4 구현과 독립적으로 테스트하기 위해 준법 검사는 목 처리 (통합은 팀장 담당)
vi.mock("@/lib/compliance", () => ({
  checkUserText: (text: string) =>
    text.includes("금칙")
      ? { ok: false, issues: [{ code: "banned_term", message: "허용되지 않는 표현입니다.", match: "금칙" }] }
      : { ok: true, issues: [] },
}));

const fx = await import("@/lib/scoring/test-fixtures");
const svc = await import("./service");
const queries = await import("@/lib/questions/queries");
const scoring = await import("@/lib/scoring");
const { db, schema, HOUR, DAY, makeUser, makeQuestion, addForecast } = fx;

afterAll(fx.cleanup);

describe("submitForecast", () => {
  it("성공: 저장 + 집계 스냅샷 기록 + 이력 오래된 순", async () => {
    const u = await makeUser();
    const q = await makeQuestion();
    const r1 = await svc.submitForecast({ userId: u.id, questionId: q.id, probability: 40, rationale: "  근거 한 줄  " });
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;
    expect(r1.forecast.rationale).toBe("근거 한 줄");
    const agg = await scoring.getCurrentAggregate(q.id);
    expect(agg).toMatchObject({ forecasterCount: 1 });
    expect(agg!.mean).toBeCloseTo(0.4, 6);

    await svc.submitForecast({ userId: u.id, questionId: q.id, probability: 60 });
    const hist = await svc.getUserForecastHistory(q.id, u.id);
    expect(hist.map((h) => h.probability)).toEqual([40, 60]);
    expect(hist[1].rationale).toBeNull();
    expect((await scoring.getCurrentAggregate(q.id))!.mean).toBeCloseTo(0.6, 6);
  });

  it("확률 검증: 1~99 정수만", async () => {
    const u = await makeUser();
    const q = await makeQuestion();
    for (const p of [0, 100, -5, 50.5, NaN, Infinity]) {
      const r = await svc.submitForecast({ userId: u.id, questionId: q.id, probability: p });
      expect(r).toMatchObject({ ok: false, error: "invalid_probability" });
    }
    for (const p of [1, 99]) {
      expect((await svc.submitForecast({ userId: u.id, questionId: q.id, probability: p })).ok).toBe(true);
    }
  });

  it("근거 280자 초과 거절, 280자는 허용", async () => {
    const u = await makeUser();
    const q = await makeQuestion();
    expect(await svc.submitForecast({ userId: u.id, questionId: q.id, probability: 50, rationale: "가".repeat(281) }))
      .toMatchObject({ ok: false, error: "rationale_too_long" });
    expect((await svc.submitForecast({ userId: u.id, questionId: q.id, probability: 50, rationale: "가".repeat(280) })).ok).toBe(true);
  });

  it("차단 사용자 / 없는 사용자 거절", async () => {
    const q = await makeQuestion();
    const banned = await makeUser({ banned: true });
    expect(await svc.submitForecast({ userId: banned.id, questionId: q.id, probability: 50 }))
      .toMatchObject({ ok: false, error: "banned" });
    expect(await svc.submitForecast({ userId: "00000000-0000-4000-8000-000000000000", questionId: q.id, probability: 50 }))
      .toMatchObject({ ok: false, error: "banned" });
  });

  it("준법 위반 근거 거절 (저장 안 됨)", async () => {
    const u = await makeUser();
    const q = await makeQuestion();
    const r = await svc.submitForecast({ userId: u.id, questionId: q.id, probability: 50, rationale: "금칙 단어" });
    expect(r).toMatchObject({ ok: false, error: "compliance" });
    expect(await svc.getUserForecastHistory(q.id, u.id)).toHaveLength(0);
  });

  it("열려 있지 않은 질문 거절: draft/closed/미오픈/마감 경과/없는 질문", async () => {
    const u = await makeUser();
    const now = Date.now();
    const cases = [
      await makeQuestion({ status: "draft" }),
      await makeQuestion({ status: "closed" }),
      await makeQuestion({ status: "resolved", outcome: true }),
      await makeQuestion({ openAt: new Date(now + HOUR), closeAt: new Date(now + DAY) }),
      await makeQuestion({ openAt: new Date(now - DAY), closeAt: new Date(now - HOUR) }),
    ];
    for (const q of cases) {
      expect(await svc.submitForecast({ userId: u.id, questionId: q.id, probability: 50 }))
        .toMatchObject({ ok: false, error: "not_open" });
    }
    expect(await svc.submitForecast({ userId: u.id, questionId: "00000000-0000-4000-8000-000000000000", probability: 50 }))
      .toMatchObject({ ok: false, error: "not_open" });
  });

  it("1분에 3회 초과 금지 (질문·사용자 단위), 오래된 예측은 세지 않음", async () => {
    const u = await makeUser();
    const other = await makeUser();
    const q = await makeQuestion();
    const q2 = await makeQuestion();
    for (let i = 0; i < 3; i++) {
      expect((await svc.submitForecast({ userId: u.id, questionId: q.id, probability: 10 + i })).ok).toBe(true);
    }
    expect(await svc.submitForecast({ userId: u.id, questionId: q.id, probability: 50 }))
      .toMatchObject({ ok: false, error: "rate_limited" });
    // 다른 질문·다른 사용자는 영향 없음
    expect((await svc.submitForecast({ userId: u.id, questionId: q2.id, probability: 50 })).ok).toBe(true);
    expect((await svc.submitForecast({ userId: other.id, questionId: q.id, probability: 50 })).ok).toBe(true);
    // 1분 전 예측은 윈도우 밖
    const u2 = await makeUser();
    for (let i = 0; i < 3; i++) await addForecast(q.id, u2.id, 30, new Date(Date.now() - 61_000));
    expect((await svc.submitForecast({ userId: u2.id, questionId: q.id, probability: 50 })).ok).toBe(true);
  });

  it("동시 제출에도 3회를 넘지 않는다", async () => {
    const u = await makeUser();
    const q = await makeQuestion();
    const results = await Promise.all(
      Array.from({ length: 6 }, (_, i) => svc.submitForecast({ userId: u.id, questionId: q.id, probability: 20 + i })),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(3);
    expect(await svc.getUserForecastHistory(q.id, u.id)).toHaveLength(3);
  });
});

describe("getRecentRationales / getUserPortfolio", () => {
  it("근거: 최신 순, 빈 근거·차단 사용자 제외, limit", async () => {
    const q = await makeQuestion();
    const a = await makeUser({ displayName: "t1-rat-a-" + Math.random().toString(36).slice(2, 8) });
    const b = await makeUser();
    const banned = await makeUser({ banned: true });
    const now = Date.now();
    const ins = (userId: string, p: number, rationale: string | null, ago: number) =>
      db.insert(schema.forecasts).values({ questionId: q.id, userId, probability: p, rationale, createdAt: new Date(now - ago) });
    await ins(a.id, 10, "첫째", 3 * HOUR);
    await ins(b.id, 20, "둘째", 2 * HOUR);
    await ins(a.id, 30, null, 90 * 60_000);
    await ins(a.id, 40, "   ", 80 * 60_000);
    await ins(banned.id, 50, "차단됨", HOUR);
    await ins(a.id, 60, "셋째", 10 * 60_000);

    const rs = await svc.getRecentRationales(q.id);
    expect(rs.map((r) => r.rationale)).toEqual(["셋째", "둘째", "첫째"]);
    expect(rs[0]).toMatchObject({ displayName: a.displayName, probability: 60 });
    expect(await svc.getRecentRationales(q.id, 2)).toHaveLength(2);
  });

  it("포트폴리오: 질문별 최신 예측, 점수 조인, 최근 갱신 순, draft 제외", async () => {
    const u = await makeUser();
    const base = new Date("2001-11-01T00:00:00Z");
    const resolved = await makeQuestion({
      status: "resolved", outcome: true, openAt: base, closeAt: new Date(base.getTime() + 10 * HOUR),
      resolvedAt: new Date(base.getTime() + DAY),
    });
    const open = await makeQuestion();
    await addForecast(resolved.id, u.id, 20, base);
    await addForecast(resolved.id, u.id, 80, new Date(base.getTime() + HOUR));
    await scoring.scoreResolvedQuestion(resolved.id);
    await addForecast(open.id, u.id, 33, new Date());

    const p = await svc.getUserPortfolio(u.id);
    expect(p.map((x) => x.questionId)).toEqual([open.id, resolved.id]);
    expect(p[0]).toMatchObject({ probability: 33, brier: null, outcome: null, status: "open" });
    expect(p[1]).toMatchObject({ probability: 80, outcome: true, status: "resolved", slug: resolved.slug });
    // (1h@20 이전 0~1h 구간: 0.64) 가중 = (0.64*1 + 0.04*9)/10 = 0.1
    expect(p[1].brier).toBeCloseTo(0.1, 5);
    expect(await svc.getUserPortfolio((await makeUser()).id)).toEqual([]);
  });
});

describe("questions queries", () => {
  it("getQuestionBySlug: draft 는 null, 없는 슬러그도 null", async () => {
    const open = await makeQuestion();
    const draft = await makeQuestion({ status: "draft" });
    expect((await queries.getQuestionBySlug(open.slug))!.id).toBe(open.id);
    expect(await queries.getQuestionBySlug(draft.slug)).toBeNull();
    expect(await queries.getQuestionBySlug("no-such-slug-xyz")).toBeNull();
  });

  it("listQuestions: draft 제외, 상태·카테고리 필터, 집계와 change24h", async () => {
    const withChange = await makeQuestion({ category: "north_korea" });
    const noPast = await makeQuestion({ category: "north_korea" });
    const noAgg = await makeQuestion({ category: "north_korea" });
    const draft = await makeQuestion({ category: "north_korea", status: "draft" });
    const closed = await makeQuestion({ category: "north_korea", status: "closed" });
    const now = Date.now();
    const snap = (questionId: string, mean: number, ago: number, elite: number | null = null) =>
      db.insert(schema.aggregateSnapshots).values({ questionId, mean, elite, forecasterCount: 3, createdAt: new Date(now - ago) });
    await snap(withChange.id, 0.3, 50 * HOUR);
    await snap(withChange.id, 0.4, 30 * HOUR); // 24h 이전 중 최신 → 기준
    await snap(withChange.id, 0.55, 5 * HOUR);
    await snap(withChange.id, 0.6, HOUR, 0.7); // 최신
    await snap(noPast.id, 0.5, 2 * HOUR);

    const all = await queries.listQuestions({ category: "north_korea", limit: 200 });
    const ids = all.map((x) => x.id);
    expect(ids).not.toContain(draft.id);
    const m = new Map(all.map((x) => [x.id, x]));
    expect(m.get(withChange.id)!.aggregate).toMatchObject({ forecasterCount: 3 });
    expect(m.get(withChange.id)!.aggregate!.mean).toBeCloseTo(0.6, 6);
    expect(m.get(withChange.id)!.aggregate!.elite).toBeCloseTo(0.7, 6);
    expect(m.get(withChange.id)!.change24h).toBeCloseTo(0.2, 6);
    expect(m.get(noPast.id)!.change24h).toBeNull();
    expect(m.get(noPast.id)!.aggregate!.mean).toBeCloseTo(0.5, 6);
    expect(m.get(noAgg.id)).toMatchObject({ aggregate: null, change24h: null });

    const onlyClosed = await queries.listQuestions({ status: "closed", category: "north_korea", limit: 200 });
    expect(onlyClosed.map((x) => x.id)).toEqual([closed.id]);
    // draft 를 명시해도 제외
    expect(await queries.listQuestions({ status: "draft", category: "north_korea" })).toEqual([]);
    const openOrDraft = await queries.listQuestions({ status: ["open", "draft"], category: "north_korea", limit: 200 });
    expect(openOrDraft.map((x) => x.id)).not.toContain(draft.id);
    expect(openOrDraft.map((x) => x.id)).not.toContain(closed.id);
  });

  it("listQuestions: limit/offset 과 open 정렬(마감 임박 순)", async () => {
    const now = Date.now();
    const q1 = await makeQuestion({ category: "japan_europe", closeAt: new Date(now + 3 * DAY) });
    const q2 = await makeQuestion({ category: "japan_europe", closeAt: new Date(now + 1 * DAY) });
    const q3 = await makeQuestion({ category: "japan_europe", closeAt: new Date(now + 2 * DAY) });
    const all = await queries.listQuestions({ status: "open", category: "japan_europe", limit: 200 });
    const mine = all.filter((x) => [q1.id, q2.id, q3.id].includes(x.id)).map((x) => x.id);
    expect(mine).toEqual([q2.id, q3.id, q1.id]);
    const page = await queries.listQuestions({ status: "open", category: "japan_europe", limit: 1, offset: 0 });
    expect(page).toHaveLength(1);
    expect(await queries.listQuestions({ status: "open", category: "japan_europe", limit: 5, offset: 100000 })).toEqual([]);
  });
});

