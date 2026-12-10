/**
 * [계약] 점수·집계 모듈 — 담당: 팀원1(백엔드·스코어링)
 * 확률 표기: DB/입력은 1~99 정수(%), 이 모듈의 반환값은 0~1 실수.
 * 순수 함수는 ./pure 에 있고 여기서 re-export 한다 (테스트 용이성).
 */
import { and, asc, desc, eq, gte, inArray, isNotNull, lt, notInArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { aggregateSnapshots, forecasts, questionScores, questions, seasons, users } from "@/db/schema";
import {
  aggregate, buildCalibrationBins, cumulativeMeans, eliteWeightFromStats, kstMonthRange, LEADERBOARD_MIN_QUESTIONS, rankRows, timeWeightedBrier,
} from "./pure";

export {
  brier, timeWeightedBrier, aggregate, eliteWeightFromStats, kstMonthRange, rankRows,
  ELITE_MIN_QUESTIONS, ELITE_BASELINE_BRIER, LEADERBOARD_MIN_QUESTIONS,
  buildCalibrationBins, calibrationBinIndex, calibrationBinLabel, cumulativeMeans, CALIBRATION_BIN_COUNT,
} from "./pure";

export type AggregateNow = { mean: number; elite: number | null; forecasterCount: number; updatedAt: Date };
export type AggregatePoint = { t: Date; mean: number; elite: number | null; forecasterCount: number };
export type LeaderboardRow = {
  rank: number; userId: string; displayName: string;
  meanBrier: number; questionsScored: number;
};
export type LeaderboardQuery =
  | { period: "all"; limit?: number }
  | { period: "month"; month: string /* YYYY-MM (KST) */; limit?: number }
  | { period: "season"; seasonId: string; limit?: number };
export type UserStats = {
  questionsForecasted: number; questionsScored: number;
  meanBrier: number | null; rankAll: number | null; eliteWeight: number;
};

const DEFAULT_LEADERBOARD_LIMIT = 100;

/** 사용자별 정예 가중치 (판정 질문 5개 미만이면 0). 입력한 모든 userId 가 맵에 포함된다 */
export async function getEliteWeights(userIds: string[]): Promise<Map<string, number>> {
  const result = new Map<string, number>();
  const ids = [...new Set(userIds)];
  for (const id of ids) result.set(id, 0);
  if (ids.length === 0) return result;

  const rows = await db
    .select({
      userId: questionScores.userId,
      meanBrier: sql<number>`avg(${questionScores.brier})::float8`,
      n: sql<number>`count(*)::int`,
    })
    .from(questionScores)
    .innerJoin(questions, eq(questions.id, questionScores.questionId))
    .where(and(inArray(questionScores.userId, ids), eq(questions.status, "resolved")))
    .groupBy(questionScores.userId);
  for (const r of rows) result.set(r.userId, eliteWeightFromStats(Number(r.meanBrier), Number(r.n)));
  return result;
}

/**
 * 현재 예측(사용자별 최신, 차단·보호자 제한 사용자 제외)으로 집계를 계산해 aggregate_snapshots 에 저장하고 반환.
 * 예측자가 0명이면 저장하지 않고 { mean: 0.5, elite: null, forecasterCount: 0 } 를 반환한다.
 */
export async function recordAggregateSnapshot(questionId: string): Promise<AggregateNow> {
  const latest = await db
    .selectDistinctOn([forecasts.userId], { userId: forecasts.userId, probability: forecasts.probability })
    .from(forecasts)
    .innerJoin(users, eq(users.id, forecasts.userId))
    .where(and(eq(forecasts.questionId, questionId), eq(users.banned, false), notInArray(users.guardianStatus, ["pending", "rejected"])))
    .orderBy(forecasts.userId, desc(forecasts.createdAt), desc(forecasts.id));

  const weights = await getEliteWeights(latest.map((l) => l.userId));
  const agg = aggregate(latest, weights);
  if (agg.forecasterCount === 0) return { ...agg, updatedAt: new Date() };

  const [row] = await db
    .insert(aggregateSnapshots)
    .values({ questionId, mean: agg.mean, elite: agg.elite, forecasterCount: agg.forecasterCount })
    .returning();
  return { ...agg, updatedAt: row.createdAt };
}

/** 최신 집계 (스냅샷 없으면 null) */
export async function getCurrentAggregate(questionId: string): Promise<AggregateNow | null> {
  const [row] = await db
    .select()
    .from(aggregateSnapshots)
    .where(eq(aggregateSnapshots.questionId, questionId))
    .orderBy(desc(aggregateSnapshots.createdAt))
    .limit(1);
  if (!row) return null;
  return { mean: row.mean, elite: row.elite, forecasterCount: row.forecasterCount, updatedAt: row.createdAt };
}

/** 집계 시계열 (그래프·위젯·API용), 오래된 순 */
export async function getAggregateHistory(questionId: string): Promise<AggregatePoint[]> {
  const rows = await db
    .select()
    .from(aggregateSnapshots)
    .where(eq(aggregateSnapshots.questionId, questionId))
    .orderBy(asc(aggregateSnapshots.createdAt), asc(aggregateSnapshots.id));
  return rows.map((r) => ({ t: r.createdAt, mean: r.mean, elite: r.elite, forecasterCount: r.forecasterCount }));
}

/**
 * 판정된 질문의 question_scores 를 (재)계산. 멱등.
 * - annulled: 점수 삭제
 * - resolved(outcome 있음): 삭제 후 재삽입 (한 트랜잭션)
 * - 그 외(open/closed/draft 등) 및 없는 질문: 아무것도 하지 않음
 * 마감 전 예측이 없는 사용자는 점수가 없다. 차단 사용자도 점수는 기록하되 리더보드에서 제외한다.
 */
export async function scoreResolvedQuestion(questionId: string): Promise<void> {
  const [q] = await db.select().from(questions).where(eq(questions.id, questionId)).limit(1);
  if (!q) return;
  if (q.status === "annulled") {
    await db.delete(questionScores).where(eq(questionScores.questionId, questionId));
    await settleGamification(questionId);
    return;
  }
  if (q.status !== "resolved" || q.outcome === null) return;
  const outcome = q.outcome;

  const rows = await db
    .select({ userId: forecasts.userId, probability: forecasts.probability, createdAt: forecasts.createdAt })
    .from(forecasts)
    .where(and(eq(forecasts.questionId, questionId), lt(forecasts.createdAt, q.closeAt)))
    .orderBy(asc(forecasts.createdAt), asc(forecasts.id));

  const byUser = new Map<string, { probability: number; createdAt: Date }[]>();
  for (const r of rows) {
    const list = byUser.get(r.userId) ?? [];
    list.push({ probability: r.probability, createdAt: r.createdAt });
    byUser.set(r.userId, list);
  }
  const scored = [...byUser].map(([userId, history]) => ({
    questionId, userId, brier: timeWeightedBrier(history, outcome, q.closeAt), forecastCount: history.length,
  }));

  await db.transaction(async (tx) => {
    await tx.delete(questionScores).where(eq(questionScores.questionId, questionId));
    if (scored.length > 0) await tx.insert(questionScores).values(scored);
  });
  await settleGamification(questionId);
}

/** 게임화 XP 정산 — 실패해도 채점 결과에는 영향 없음 */
async function settleGamification(questionId: string): Promise<void> {
  try {
    const { settleQuestionXp } = await import("@/lib/gamification");
    await settleQuestionXp(questionId);
  } catch (err) {
    console.error("settleQuestionXp failed", err);
  }
}

async function computeLeaderboard(q: LeaderboardQuery): Promise<LeaderboardRow[]> {
  // 차단·보호자 동의 전/거부 사용자는 순위에서 제외
  const conds = [eq(questions.status, "resolved"), eq(users.banned, false), notInArray(users.guardianStatus, ["pending", "rejected"])];
  let minQuestions: number = LEADERBOARD_MIN_QUESTIONS.all;

  if (q.period === "month") {
    const { start, end } = kstMonthRange(q.month);
    conds.push(gte(questions.resolvedAt, start), lt(questions.resolvedAt, end));
    minQuestions = LEADERBOARD_MIN_QUESTIONS.month;
  } else if (q.period === "season") {
    const [season] = await db.select().from(seasons).where(eq(seasons.id, q.seasonId)).limit(1);
    if (!season) return [];
    conds.push(gte(questions.resolvedAt, season.startsAt), lt(questions.resolvedAt, season.endsAt));
    minQuestions = LEADERBOARD_MIN_QUESTIONS.season;
  }

  const rows = await db
    .select({
      userId: questionScores.userId,
      displayName: users.displayName,
      meanBrier: sql<number>`avg(${questionScores.brier})::float8`,
      questionsScored: sql<number>`count(*)::int`,
    })
    .from(questionScores)
    .innerJoin(questions, eq(questions.id, questionScores.questionId))
    .innerJoin(users, eq(users.id, questionScores.userId))
    .where(and(...conds))
    .groupBy(questionScores.userId, users.displayName)
    .having(sql`count(*) >= ${minQuestions}`);

  return rankRows(rows.map((r) => ({
    userId: r.userId, displayName: r.displayName,
    meanBrier: Number(r.meanBrier), questionsScored: Number(r.questionsScored),
  })));
}

/**
 * 리더보드. 기간 내 "판정(resolvedAt)된" 질문의 평균 브라이어 오름차순.
 * 최소 판정 질문 수: all 5 / month 3 / season 5. 차단·보호자 제한(pending/rejected) 사용자 제외.
 * 동점(평균 브라이어 동일)은 같은 순위(1,1,3), 표시 순서는 질문 수 많은 순 → userId.
 * month 는 KST 월 경계 [1일 00:00 KST, 다음 달 1일 00:00 KST). limit 기본 100.
 */
export async function getLeaderboard(q: LeaderboardQuery): Promise<LeaderboardRow[]> {
  const all = await computeLeaderboard(q);
  const limit = q.limit ?? DEFAULT_LEADERBOARD_LIMIT;
  return limit > 0 ? all.slice(0, limit) : [];
}

export async function getUserStats(userId: string): Promise<UserStats> {
  const [forecasted] = await db
    .select({ n: sql<number>`count(distinct ${forecasts.questionId})::int` })
    .from(forecasts)
    .where(eq(forecasts.userId, userId));
  const [scored] = await db
    .select({
      n: sql<number>`count(*)::int`,
      meanBrier: sql<number | null>`avg(${questionScores.brier})::float8`,
    })
    .from(questionScores)
    .innerJoin(questions, eq(questions.id, questionScores.questionId))
    .where(and(eq(questionScores.userId, userId), eq(questions.status, "resolved")));

  const board = await computeLeaderboard({ period: "all" });
  const mine = board.find((r) => r.userId === userId);
  const weights = await getEliteWeights([userId]);

  return {
    questionsForecasted: Number(forecasted?.n ?? 0),
    questionsScored: Number(scored?.n ?? 0),
    meanBrier: scored?.meanBrier == null ? null : Number(scored.meanBrier),
    rankAll: mine ? mine.rank : null,
    eliteWeight: weights.get(userId) ?? 0,
  };
}

/* ───────── 3차 계약: 개인 정확도 분석 — 담당: 팀원1 구현, 팀원2 마이페이지에서 호출 ───────── */
export type CalibrationBin = {
  /** 확률 구간 0~9 (0=1~10%, 9=91~99%) */
  bin: number; label: string; forecasts: number;
  /** 구간 내 평균 예측확률(0~1) */
  meanForecast: number;
  /** 구간 내 실제 YES 비율(0~1) */
  observedRate: number;
};
export type ScorePoint = { questionId: string; slug: string; title: string; resolvedAt: Date; brier: number; cumulativeMeanBrier: number };

/**
 * 사용자의 판정 질문별 최종(마감 직전) 예측을 10% 구간으로 묶은 보정 표. 판정 질문이 없으면 []
 * - status=resolved 이고 outcome 이 있는 질문만. 마감(closeAt) 이전 예측만 인정, 질문당 마지막 1건 (DISTINCT ON, 단일 쿼리).
 * - 건수 0 인 구간은 제외.
 */
export async function getUserCalibration(userId: string): Promise<CalibrationBin[]> {
  const rows = await db
    .selectDistinctOn([forecasts.questionId], {
      probability: forecasts.probability, outcome: questions.outcome,
    })
    .from(forecasts)
    .innerJoin(questions, eq(questions.id, forecasts.questionId))
    .where(and(
      eq(forecasts.userId, userId),
      eq(questions.status, "resolved"),
      isNotNull(questions.outcome),
      lt(forecasts.createdAt, questions.closeAt),
    ))
    .orderBy(forecasts.questionId, desc(forecasts.createdAt), desc(forecasts.id));
  return buildCalibrationBins(rows.map((r) => ({ probability: r.probability, outcome: r.outcome === true })));
}

/**
 * 판정 시각 오름차순 개인 점수 이력 + 누적 평균 브라이어 (그래프용). 최대 limit(기본 200)건.
 * - annulled·미판정 질문 제외 (status=resolved 만).
 * - 누적 평균은 "전체 이력 기준"(첫 판정부터 앞에서 평균)으로 계산한 뒤, 최근 limit 건만 잘라 반환한다.
 *   따라서 잘린 구간의 첫 점도 그 이전 이력이 반영된 값이다.
 * - 동일 resolvedAt 은 questionId 순으로 결정적 정렬.
 */
export async function getUserScoreHistory(userId: string, limit = 200): Promise<ScorePoint[]> {
  if (!Number.isFinite(limit) || limit <= 0) return [];
  const rows = await db
    .select({
      questionId: questions.id, slug: questions.slug, title: questions.title,
      resolvedAt: questions.resolvedAt, brier: questionScores.brier,
    })
    .from(questionScores)
    .innerJoin(questions, eq(questions.id, questionScores.questionId))
    .where(and(
      eq(questionScores.userId, userId), eq(questions.status, "resolved"), isNotNull(questions.resolvedAt),
    ))
    .orderBy(asc(questions.resolvedAt), asc(questions.id));
  const cum = cumulativeMeans(rows.map((r) => r.brier));
  const points: ScorePoint[] = rows.map((r, i) => ({
    questionId: r.questionId, slug: r.slug, title: r.title,
    resolvedAt: r.resolvedAt as Date, brier: r.brier, cumulativeMeanBrier: cum[i],
  }));
  return points.slice(-Math.floor(limit));
}
