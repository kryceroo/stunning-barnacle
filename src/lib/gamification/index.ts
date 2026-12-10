/**
 * 게임화 백엔드 계약 — 팀원1 구현 (4차). 규칙 상수·순수 함수는 ./rules (팀장 소유, 수정 금지).
 * 모든 쓰기는 멱등(xp_events unique userId+kind+refId). banned/flagged 사용자는 리그·XP 집계에서 제외.
 * 훅: submitForecast → awardForecastXp, scoreResolvedQuestion → settleQuestionXp(재채점·무효화 시 delete & reinsert),
 *     runTick → 주간 마감(runWeeklyLeagueClose) + 새 주 코호트 배정(ensureLeagueMembership 일괄).
 */
import type { BadgeDef } from "./rules";

export type Progress = {
  userId: string; totalXp: number; level: number; xpToNext: number;
  leagueTier: number; leagueName: string; streakWeeks: number; bestStreakWeeks: number; streakFreezes: number;
};
export type LeagueRow = { userId: string; displayName: string; weeklyXp: number; rank: number; zone: "promote" | "safe" | "demote"; isMe: boolean };
export type LeagueView = { weekStart: string; tier: number; tierName: string; endsAt: Date; cohortId: string | null; rows: LeagueRow[] };
export type PublicProfile = {
  userId: string; displayName: string; joinedAt: Date; progress: Progress;
  badges: (BadgeDef & { earnedAt: Date })[]; resolvedCount: number; meanBrier: number | null;
};

const todo = (): never => { throw new Error("TODO 팀원1"); };

/** 이벤트 1건 적립. 이미 있으면 false. 주간 상한은 kind 별로 호출 측(award*)이 적용 */
export async function awardXp(_userId: string, _kind: string, _refId: string, _amount: number, _at?: Date): Promise<boolean> { return todo(); }
/** 예측 제출 후 호출: 질문당 첫 예측 +2, 근거 ≥20자 +1, 각각 주간 상한. 연속 주 갱신은 주 마감에서 */
export async function awardForecastXp(_input: { userId: string; questionId: string; forecastId: string; rationale: string | null; isFirstOnQuestion: boolean }): Promise<void> { return todo(); }
/** 질문 확정 채점 후 호출: 참여자별 settleXp + 역발상 보너스 + 뱃지 평가. 재채점/무효 시 기존 settle 이벤트 삭제 후 재삽입 */
export async function settleQuestionXp(_questionId: string): Promise<void> { return todo(); }
export async function getProgress(_userId: string): Promise<Progress> { return todo(); }
export async function evaluateBadges(_userId: string): Promise<string[]> { return todo(); }
/** 이번 주 코호트가 없으면 같은 티어의 open 코호트(30명 미만)에 넣거나 새로 만든다 */
export async function ensureLeagueMembership(_userId: string, _now?: Date): Promise<void> { return todo(); }
/** 지난 주 코호트 마감: finalXp/finalRank/result 기록, 티어 이동, 스트릭 갱신, 티어 뱃지. 멱등 */
export async function runWeeklyLeagueClose(_now?: Date): Promise<{ closedCohorts: number; promoted: number; demoted: number }> { return todo(); }
/** 내 이번 주 리그 현황 (xp_events 로 실시간 순위) */
export async function getLeagueView(_userId: string, _now?: Date): Promise<LeagueView> { return todo(); }
export async function getPublicProfile(_displayName: string): Promise<PublicProfile | null> { return todo(); }
