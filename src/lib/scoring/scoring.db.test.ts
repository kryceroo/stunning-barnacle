import { afterAll, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";

const fx = await import("./test-fixtures");
const scoring = await import("@/lib/scoring");
const { db, schema, HOUR, DAY, makeUser, makeQuestion, makeSeason, addForecast } = fx;

afterAll(fx.cleanup);

const scoresOf = (qid: string) =>
  db.select().from(schema.questionScores).where(eq(schema.questionScores.questionId, qid));

/** 과거(2001년) 질문: 0h 오픈 가정, close = base+10h. 판정 시각 resolvedAt 지정 */
async function pastQuestion(base: Date, resolvedAt: Date, outcome = true, status: "resolved" | "annulled" | "open" | "closed" = "resolved") {
  return makeQuestion({
    status, outcome: status === "resolved" ? outcome : null,
    openAt: base, closeAt: new Date(base.getTime() + 10 * HOUR),
    resolveBy: new Date(base.getTime() + 20 * HOUR),
    resolvedAt: status === "resolved" ? resolvedAt : null,
  });
}

describe("scoreResolvedQuestion", () => {
  it("시간가중 브라이어를 저장하고, 마감 후 예측은 무시하며, 멱등이다", async () => {
    const base = new Date("2001-01-10T00:00:00Z");
    const q = await pastQuestion(base, new Date("2001-01-12T00:00:00Z"), true);
    const u1 = await makeUser();
    const u2 = await makeUser();
    const u3 = await makeUser();
    await addForecast(q.id, u1.id, 60, new Date(base.getTime()));
    await addForecast(q.id, u1.id, 90, new Date(base.getTime() + 5 * HOUR));
    await addForecast(q.id, u1.id, 1, new Date(base.getTime() + 12 * HOUR)); // 마감 후
    await addForecast(q.id, u2.id, 50, new Date(base.getTime() + 1 * HOUR));
    await addForecast(q.id, u3.id, 99, new Date(base.getTime() + 11 * HOUR)); // 마감 후만 → 점수 없음

    await scoring.scoreResolvedQuestion(q.id);
    await scoring.scoreResolvedQuestion(q.id); // 멱등
    const rows = await scoresOf(q.id);
    expect(rows).toHaveLength(2);
    const m = new Map(rows.map((r) => [r.userId, r]));
    expect(m.get(u1.id)!.brier).toBeCloseTo(0.085, 5);
    expect(m.get(u1.id)!.forecastCount).toBe(2);
    expect(m.get(u2.id)!.brier).toBeCloseTo(0.25, 5);
    expect(m.has(u3.id)).toBe(false);
  });

  it("판정 번복(outcome 변경) 후 재실행하면 갱신된다", async () => {
    const base = new Date("2001-02-10T00:00:00Z");
    const q = await pastQuestion(base, new Date("2001-02-12T00:00:00Z"), true);
    const u = await makeUser();
    await addForecast(q.id, u.id, 80, base);
    await scoring.scoreResolvedQuestion(q.id);
    expect((await scoresOf(q.id))[0].brier).toBeCloseTo(0.04, 5);
    await db.update(schema.questions).set({ outcome: false }).where(eq(schema.questions.id, q.id));
    await scoring.scoreResolvedQuestion(q.id);
    const rows = await scoresOf(q.id);
    expect(rows).toHaveLength(1);
    expect(rows[0].brier).toBeCloseTo(0.64, 5);
  });

  it("annulled 면 점수를 삭제한다", async () => {
    const base = new Date("2001-03-10T00:00:00Z");
    const q = await pastQuestion(base, new Date("2001-03-12T00:00:00Z"), true);
    const u = await makeUser();
    await addForecast(q.id, u.id, 80, base);
    await scoring.scoreResolvedQuestion(q.id);
    expect(await scoresOf(q.id)).toHaveLength(1);
    await db.update(schema.questions).set({ status: "annulled", outcome: null }).where(eq(schema.questions.id, q.id));
    await scoring.scoreResolvedQuestion(q.id);
    expect(await scoresOf(q.id)).toHaveLength(0);
  });

  it("resolved 가 아니거나 없는 질문은 아무것도 하지 않는다", async () => {
    const base = new Date("2001-04-10T00:00:00Z");
    const u = await makeUser();
    for (const status of ["open", "closed", "draft"] as const) {
      const q = await makeQuestion({ status, openAt: base, closeAt: new Date(base.getTime() + 10 * HOUR) });
      await addForecast(q.id, u.id, 70, base);
      await scoring.scoreResolvedQuestion(q.id);
      expect(await scoresOf(q.id)).toHaveLength(0);
    }
    await expect(scoring.scoreResolvedQuestion("00000000-0000-4000-8000-000000000000")).resolves.toBeUndefined();
  });
});

describe("정예 가중치 · 리더보드 · 통계", () => {
  it("5개 미만이면 가중치 0, 5개면 0.25-평균, 나쁘면 0", async () => {
    const good = await makeUser();
    const few = await makeUser();
    const bad = await makeUser();
    const base = new Date("2001-05-01T00:00:00Z");
    for (let i = 0; i < 5; i++) {
      const b = new Date(base.getTime() + i * DAY);
      const q = await pastQuestion(b, new Date(b.getTime() + 2 * DAY), true);
      await addForecast(q.id, good.id, 80, b); // 0.04
      await addForecast(q.id, bad.id, 10, b); // 0.81
      if (i < 4) await addForecast(q.id, few.id, 90, b);
      await scoring.scoreResolvedQuestion(q.id);
    }
    const w = await scoring.getEliteWeights([good.id, few.id, bad.id, good.id]);
    expect(w.get(good.id)).toBeCloseTo(0.21, 5);
    expect(w.get(few.id)).toBe(0);
    expect(w.get(bad.id)).toBe(0);
    expect((await scoring.getEliteWeights([])).size).toBe(0);

    // 통계
    const s = await scoring.getUserStats(good.id);
    expect(s.questionsForecasted).toBe(5);
    expect(s.questionsScored).toBe(5);
    expect(s.meanBrier).toBeCloseTo(0.04, 5);
    expect(s.eliteWeight).toBeCloseTo(0.21, 5);
    expect(s.rankAll).not.toBeNull();
    const sf = await scoring.getUserStats(few.id);
    expect(sf.questionsScored).toBe(4);
    expect(sf.rankAll).toBeNull(); // 최소 5개 미만
    const none = await scoring.getUserStats((await makeUser()).id);
    expect(none).toEqual({ questionsForecasted: 0, questionsScored: 0, meanBrier: null, rankAll: null, eliteWeight: 0 });

    // 전체 리더보드: 최소 5개, good 이 bad 보다 위
    const lb = await scoring.getLeaderboard({ period: "all", limit: 100000 });
    const mine = lb.filter((r) => [good.id, few.id, bad.id].includes(r.userId));
    expect(mine.map((r) => r.userId)).toEqual([good.id, bad.id]);
    expect(mine[0].rank).toBeLessThan(mine[1].rank);
    expect(mine[0].questionsScored).toBe(5);
  });

  it("월 리더보드: KST 월 경계, 최소 3개, 동점 같은 순위, 차단 사용자 제외", async () => {
    const a = await makeUser();
    const b = await makeUser();
    const c = await makeUser();
    const banned = await makeUser({ banned: true });
    const base = new Date("2001-06-05T00:00:00Z");
    // 2001-06 (KST): [2001-05-31T15:00Z, 2001-06-30T15:00Z)
    const resolvedTimes = [
      new Date("2001-05-31T15:00:00Z"), // 경계 포함(6/1 00:00 KST)
      new Date("2001-06-15T00:00:00Z"),
      new Date("2001-06-30T14:59:59Z"), // 마지막 순간 포함
    ];
    for (const [i, rt] of resolvedTimes.entries()) {
      const bq = new Date(base.getTime() + i * DAY);
      const q = await pastQuestion(bq, rt, true);
      await addForecast(q.id, a.id, 80, bq); // 0.04
      await addForecast(q.id, b.id, 80, bq); // 0.04 (동점)
      await addForecast(q.id, c.id, 60, bq); // 0.16
      await addForecast(q.id, banned.id, 99, bq);
      await scoring.scoreResolvedQuestion(q.id);
    }
    // 경계 검증용 사용자: 6/1 00:00 KST 직전 / 7/1 00:00 KST 정각 판정은 6월 밖 → 6월 안 질문은 1개뿐
    const edge = await makeUser();
    for (const [i, rt] of [new Date("2001-05-31T14:59:59Z"), new Date("2001-06-30T15:00:00Z"), new Date("2001-06-15T00:00:00Z")].entries()) {
      const bq = new Date(base.getTime() + (10 + i) * DAY);
      const q = await pastQuestion(bq, rt, true);
      await addForecast(q.id, edge.id, 90, bq);
      await scoring.scoreResolvedQuestion(q.id);
    }

    const lb = await scoring.getLeaderboard({ period: "month", month: "2001-06" });
    const byUser = new Map(lb.map((r) => [r.userId, r]));
    expect(byUser.has(banned.id)).toBe(false);
    expect(byUser.get(a.id)!.rank).toBe(1);
    expect(byUser.get(b.id)!.rank).toBe(1);
    expect(byUser.get(c.id)!.rank).toBe(3);
    expect(byUser.get(a.id)!.questionsScored).toBe(3);
    expect(byUser.get(a.id)!.meanBrier).toBeCloseTo(0.04, 5);
    // edge: 월 안에 든 질문은 1개뿐 → 최소 3개 미달
    expect(byUser.has(edge.id)).toBe(false);
    expect(lb.map((r) => r.rank)).toEqual([...lb.map((r) => r.rank)].sort((x, y) => x - y));

    // limit
    const top1 = await scoring.getLeaderboard({ period: "month", month: "2001-06", limit: 1 });
    expect(top1).toHaveLength(1);
    // 잘못된 월 형식
    await expect(scoring.getLeaderboard({ period: "month", month: "2001-6" })).rejects.toThrow(RangeError);
    // 데이터 없는 월
    expect(await scoring.getLeaderboard({ period: "month", month: "1990-01" })).toEqual([]);
  });

  it("시즌 리더보드: 시즌 기간 내 판정만, 최소 5개, 없는 시즌은 빈 배열", async () => {
    const season = await makeSeason(new Date("2001-08-01T00:00:00Z"), new Date("2001-09-01T00:00:00Z"));
    const u5 = await makeUser();
    const u4 = await makeUser();
    for (let i = 0; i < 5; i++) {
      const bq = new Date(Date.UTC(2001, 7, 2 + i));
      const q = await pastQuestion(bq, new Date(bq.getTime() + 2 * DAY), false);
      await addForecast(q.id, u5.id, 20, bq); // 0.04
      if (i < 4) await addForecast(q.id, u4.id, 20, bq);
      await scoring.scoreResolvedQuestion(q.id);
    }
    // 시즌 밖 판정 1개 (u4 가 5개를 채우지 못하게)
    const out = await pastQuestion(new Date("2001-09-05T00:00:00Z"), new Date("2001-09-07T00:00:00Z"), false);
    await addForecast(out.id, u4.id, 20, new Date("2001-09-05T00:00:00Z"));
    await scoring.scoreResolvedQuestion(out.id);

    const lb = await scoring.getLeaderboard({ period: "season", seasonId: season.id });
    expect(lb.map((r) => r.userId)).toEqual([u5.id]);
    expect(lb[0]).toMatchObject({ rank: 1, questionsScored: 5 });
    expect(lb[0].meanBrier).toBeCloseTo(0.04, 5);
    expect(await scoring.getLeaderboard({ period: "season", seasonId: "00000000-0000-4000-8000-000000000000" })).toEqual([]);
  });
});

describe("집계 스냅샷", () => {
  it("현재 예측(사용자별 최신)으로 평균을 저장하고, 차단 사용자는 제외, 시계열은 오래된 순", async () => {
    const q = await makeQuestion();
    expect(await scoring.getCurrentAggregate(q.id)).toBeNull();
    expect(await scoring.getAggregateHistory(q.id)).toEqual([]);
    const empty = await scoring.recordAggregateSnapshot(q.id);
    expect(empty).toMatchObject({ forecasterCount: 0, elite: null });
    expect(await scoring.getCurrentAggregate(q.id)).toBeNull(); // 0명이면 저장 안 함

    const a = await makeUser();
    const b = await makeUser();
    const banned = await makeUser({ banned: true });
    const now = Date.now();
    await addForecast(q.id, a.id, 10, new Date(now - 3 * HOUR));
    await addForecast(q.id, a.id, 30, new Date(now - 2 * HOUR)); // a 의 최신
    await addForecast(q.id, b.id, 70, new Date(now - 1 * HOUR));
    await addForecast(q.id, banned.id, 99, new Date(now - 1 * HOUR));

    const s1 = await scoring.recordAggregateSnapshot(q.id);
    expect(s1.mean).toBeCloseTo(0.5, 6);
    expect(s1.elite).toBeNull();
    expect(s1.forecasterCount).toBe(2);
    await addForecast(q.id, b.id, 90, new Date());
    const s2 = await scoring.recordAggregateSnapshot(q.id);
    expect(s2.mean).toBeCloseTo(0.6, 6);

    const cur = await scoring.getCurrentAggregate(q.id);
    expect(cur!.mean).toBeCloseTo(0.6, 6);
    const hist = await scoring.getAggregateHistory(q.id);
    expect(hist.map((p) => Number(p.mean.toFixed(2)))).toEqual([0.5, 0.6]);
    expect(hist[0].t.getTime()).toBeLessThanOrEqual(hist[1].t.getTime());
  });

  it("정예 자격자가 있으면 가중 평균이 저장된다", async () => {
    const expert = await makeUser();
    const novice = await makeUser();
    const base = new Date("2001-10-01T00:00:00Z");
    for (let i = 0; i < 5; i++) {
      const b = new Date(base.getTime() + i * DAY);
      const q = await pastQuestion(b, new Date(b.getTime() + 2 * DAY), true);
      await addForecast(q.id, expert.id, 80, b);
      await scoring.scoreResolvedQuestion(q.id);
    }
    const q = await makeQuestion();
    await addForecast(q.id, expert.id, 80, new Date(Date.now() - HOUR));
    await addForecast(q.id, novice.id, 20, new Date(Date.now() - HOUR));
    const s = await scoring.recordAggregateSnapshot(q.id);
    expect(s.mean).toBeCloseTo(0.5, 6);
    expect(s.elite).toBeCloseTo(0.8, 6); // 자격자는 expert 한 명
    const row = await db.select().from(schema.aggregateSnapshots).where(inArray(schema.aggregateSnapshots.questionId, [q.id]));
    expect(row[0].elite).toBeCloseTo(0.8, 6);
  });
});
