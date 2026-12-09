/**
 * 순수 점수 함수 — DB·서버 의존성 없음 (vitest 에서 바로 import 가능).
 * 확률 표기: 입력 이력은 1~99 정수(%), 브라이어·집계 반환은 0~1 실수.
 */

/** 정예 가중치 자격: 판정(점수 산출) 질문 최소 개수 */
export const ELITE_MIN_QUESTIONS = 5;
/** 50% 찍기의 브라이어 점수. 이보다 나쁘면 가중치 0 */
export const ELITE_BASELINE_BRIER = 0.25;
/** 리더보드 최소 판정 질문 수 */
export const LEADERBOARD_MIN_QUESTIONS = { all: 5, month: 3, season: 5 } as const;

/** 단일 브라이어 (p 0~1). 범위를 벗어나거나 NaN 이면 RangeError */
export function brier(p: number, outcome: boolean): number {
  if (!Number.isFinite(p) || p < 0 || p > 1) throw new RangeError(`확률은 0~1 이어야 합니다: ${p}`);
  const o = outcome ? 1 : 0;
  return (p - o) ** 2;
}

/**
 * 시간가중 브라이어.
 * - 마감 시각 이후(createdAt >= closeAt)의 예측은 무시한다.
 * - 첫 유효 예측 시각 ~ closeAt 구간에서 각 예측이 유지된 시간으로 (p-o)^2 를 가중평균.
 * - 동일 시각 예측은 입력 순서상 마지막 것만 유효(앞선 것은 유지시간 0).
 * - 유효 예측이 하나도 없으면(빈 이력, 전부 마감 이후) RangeError — 호출자가 해당 사용자를 건너뛰어야 한다.
 * history 는 시간순이어야 하나, 안전을 위해 (안정) 정렬한다.
 */
export function timeWeightedBrier(
  history: { probability: number; createdAt: Date }[], outcome: boolean, closeAt: Date,
): number {
  const close = closeAt.getTime();
  const valid = history
    .map((h) => ({ p: h.probability / 100, t: h.createdAt.getTime() }))
    .filter((h) => Number.isFinite(h.t) && h.t < close)
    .sort((a, b) => a.t - b.t);
  if (valid.length === 0) throw new RangeError("마감 전 예측이 없어 점수를 계산할 수 없습니다");

  let weighted = 0;
  let total = 0;
  for (let i = 0; i < valid.length; i++) {
    const end = i + 1 < valid.length ? valid[i + 1].t : close;
    const dur = end - valid[i].t;
    weighted += dur * brier(valid[i].p, outcome);
    total += dur;
  }
  // 첫 예측 < close 이므로 total > 0
  return weighted / total;
}

/**
 * 현재 예측들(1~99)과 가중치로 단순 평균·정예 예측을 계산.
 * - 같은 userId 가 중복되면 배열 뒤쪽(최신)만 사용.
 * - weights 에 없거나 0 이하인 사용자는 정예 계산에서 제외. 가중치 합이 0 이면 elite=null.
 * - 예측자 0명이면 { mean: 0.5, elite: null, forecasterCount: 0 } (mean 은 의미 없는 중립값).
 */
export function aggregate(
  current: { userId: string; probability: number }[], weights: Map<string, number>,
): { mean: number; elite: number | null; forecasterCount: number } {
  const latest = new Map<string, number>();
  for (const c of current) latest.set(c.userId, c.probability);
  const n = latest.size;
  if (n === 0) return { mean: 0.5, elite: null, forecasterCount: 0 };

  let sum = 0;
  let wSum = 0;
  let wpSum = 0;
  for (const [userId, prob] of latest) {
    sum += prob;
    const w = weights.get(userId) ?? 0;
    if (Number.isFinite(w) && w > 0) {
      wSum += w;
      wpSum += w * prob;
    }
  }
  return {
    mean: sum / (n * 100),
    elite: wSum > 0 ? wpSum / (wSum * 100) : null,
    forecasterCount: n,
  };
}

/** 정예 가중치: 판정 질문 ≥5개만 자격, w = max(0, 0.25 - 평균브라이어) */
export function eliteWeightFromStats(meanBrier: number, questionsScored: number): number {
  if (questionsScored < ELITE_MIN_QUESTIONS) return 0;
  return Math.max(0, ELITE_BASELINE_BRIER - meanBrier);
}

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** "YYYY-MM"(KST) → [start, end) UTC 시각. 형식이 틀리면 RangeError */
export function kstMonthRange(month: string): { start: Date; end: Date } {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
  if (!m) throw new RangeError(`월 형식은 YYYY-MM 이어야 합니다: ${month}`);
  const y = Number(m[1]);
  const mo = Number(m[2]);
  return {
    start: new Date(Date.UTC(y, mo - 1, 1) - KST_OFFSET_MS),
    end: new Date(Date.UTC(y, mo, 1) - KST_OFFSET_MS),
  };
}

/**
 * 순위 부여. 정렬: 평균 브라이어 오름차순 → 판정 질문 수 내림차순 → userId.
 * 동점(평균 브라이어가 1e-9 이내로 같음)은 같은 순위, 다음 순위는 건너뜀(1,1,3 방식).
 */
export function rankRows<T extends { userId: string; meanBrier: number; questionsScored: number }>(
  rows: T[],
): (T & { rank: number })[] {
  const key = (r: T) => Math.round(r.meanBrier * 1e9);
  const sorted = [...rows].sort((a, b) =>
    key(a) - key(b) || b.questionsScored - a.questionsScored || (a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0));
  let prevKey: number | null = null;
  let prevRank = 0;
  return sorted.map((r, i) => {
    const k = key(r);
    const rank = prevKey !== null && k === prevKey ? prevRank : i + 1;
    prevKey = k;
    prevRank = rank;
    return { ...r, rank };
  });
}
