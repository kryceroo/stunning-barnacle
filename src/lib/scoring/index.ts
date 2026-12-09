/**
 * [계약] 점수·집계 모듈 — 담당: 팀원1(백엔드·스코어링)
 * 확률 표기: DB/입력은 1~99 정수(%), 이 모듈의 반환값은 0~1 실수.
 */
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

/** 순수: 단일 브라이어 (p 0~1) */
export function brier(p: number, outcome: boolean): number { void p; void outcome; throw new Error("TODO 팀원1"); }

/** 순수: 시간가중 브라이어. history 는 1~99 정수, 시간순. 첫 예측~마감 구간을 각 예측의 유지시간으로 가중 */
export function timeWeightedBrier(
  history: { probability: number; createdAt: Date }[], outcome: boolean, closeAt: Date,
): number { void history; void outcome; void closeAt; throw new Error("TODO 팀원1"); }

/** 순수: 현재 예측들(1~99)과 사용자 가중치로 평균·정예 집계 */
export function aggregate(
  current: { userId: string; probability: number }[], weights: Map<string, number>,
): { mean: number; elite: number | null; forecasterCount: number } { void current; void weights; throw new Error("TODO 팀원1"); }

/** 사용자별 정예 가중치 (판정 질문 5개 미만이면 0) */
export async function getEliteWeights(userIds: string[]): Promise<Map<string, number>> { void userIds; throw new Error("TODO 팀원1"); }

/** 현재 예측으로 집계를 계산해 aggregate_snapshots 에 저장하고 반환 */
export async function recordAggregateSnapshot(questionId: string): Promise<AggregateNow> { void questionId; throw new Error("TODO 팀원1"); }

/** 최신 집계 (스냅샷 없으면 null) */
export async function getCurrentAggregate(questionId: string): Promise<AggregateNow | null> { void questionId; throw new Error("TODO 팀원1"); }

/** 집계 시계열 (그래프·위젯·API용), 오래된 순 */
export async function getAggregateHistory(questionId: string): Promise<AggregatePoint[]> { void questionId; throw new Error("TODO 팀원1"); }

/** 판정된 질문의 question_scores 를 (재)계산. 멱등. annulled 면 점수 삭제 */
export async function scoreResolvedQuestion(questionId: string): Promise<void> { void questionId; throw new Error("TODO 팀원1"); }

export async function getLeaderboard(q: LeaderboardQuery): Promise<LeaderboardRow[]> { void q; throw new Error("TODO 팀원1"); }

export async function getUserStats(userId: string): Promise<UserStats> { void userId; throw new Error("TODO 팀원1"); }
