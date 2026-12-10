/**
 * 게임화 규칙 — 팀장 소유. 순수 상수·함수 (DB 없음). 규칙 페이지·약관은 이 상수에서 문구를 만든다.
 * 원칙: 정확도 중심, 참여 XP 는 상한, 무작위 보상(뽑기·랜덤박스·확률형) 없음, 돈으로 등급 구매 불가.
 */
export const SKILL_BASELINE_BRIER = 0.25; // 50% 찍기

export const XP = {
  forecast: 2, forecastWeeklyCap: 60,
  rationale: 1, rationaleMinChars: 20, rationaleWeeklyCap: 15,
  settleMax: 40,
  contrarianBonus: 15,
} as const;

export const LEAGUE = {
  tiers: ["브론즈", "실버", "골드", "플래티넘", "다이아", "마스터"] as const,
  cohortSize: 30, promoteTop: 5, demoteBottom: 5, minCohortForMovement: 10, minWeeklyXpToPromote: 10,
} as const;
export const STREAK = { minForecastsPerWeek: 3, freezeEveryWeeks: 4, maxFreezes: 2 } as const;

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** 실력 점수 0..1: Brier 0 → 1, 0.25(50% 찍기) 이상 → 0 */
export function skillScore(brier: number): number {
  return clamp(1 - brier / SKILL_BASELINE_BRIER, 0, 1);
}
export function settleXp(brier: number): number {
  return Math.round(XP.settleMax * skillScore(brier));
}
/** 군중 평균과 반대로 갔는데 맞힌 경우 (p: 사용자 YES 확률, crowd: 군중 평균, outcome: 1=YES) */
export function isContrarianHit(p: number, crowd: number, outcome: 0 | 1): boolean {
  return outcome === 1 ? crowd <= 0.2 && p >= 0.6 : crowd >= 0.8 && p <= 0.4;
}
export function levelFromXp(totalXp: number): number {
  return Math.floor(Math.sqrt(Math.max(0, totalXp) / 40)) + 1;
}
export function xpForLevel(level: number): number {
  return 40 * (Math.max(1, level) - 1) ** 2;
}

/** 해당 시각이 속한 주의 월요일 00:00 KST 를 "YYYY-MM-DD" 로 */
export function weekStartKst(at: Date): string {
  const k = new Date(at.getTime() + 9 * 3600e3);
  const dow = (k.getUTCDay() + 6) % 7; // 월=0
  k.setUTCDate(k.getUTCDate() - dow);
  return k.toISOString().slice(0, 10);
}
/** 주 시작(YYYY-MM-DD, KST 월요일) → [시작, 다음 주 시작) UTC Date */
export function weekRange(weekStart: string): { from: Date; to: Date } {
  const from = new Date(`${weekStart}T00:00:00+09:00`);
  return { from, to: new Date(from.getTime() + 7 * 86400e3) };
}
export function addWeeks(weekStart: string, n: number): string {
  return weekStartKst(new Date(weekRange(weekStart).from.getTime() + n * 7 * 86400e3 + 3600e3));
}

export type Movement = "promoted" | "demoted" | "stayed";
/** rankedXp: 코호트 구성원의 주간 XP 내림차순 (동점은 호출 측이 안정 정렬). 반환: 각 순위(0부터)의 결과 */
export function leagueMovements(rankedXp: number[], tier: number): Movement[] {
  const n = rankedXp.length;
  const maxTier = LEAGUE.tiers.length - 1;
  return rankedXp.map((xp, i) => {
    if (n < LEAGUE.minCohortForMovement) return "stayed";
    if (i < LEAGUE.promoteTop && tier < maxTier && xp >= LEAGUE.minWeeklyXpToPromote) return "promoted";
    if (i >= n - LEAGUE.demoteBottom && tier > 0) return "demoted";
    return "stayed";
  });
}

/** 연속 주 갱신. forecastsThisWeek: 그 주에 서로 다른 질문 예측 수 */
export function nextStreak(
  s: { streakWeeks: number; streakFreezes: number },
  forecastsThisWeek: number,
): { streakWeeks: number; streakFreezes: number; usedFreeze: boolean } {
  if (forecastsThisWeek >= STREAK.minForecastsPerWeek) {
    const weeks = s.streakWeeks + 1;
    const gain = weeks % STREAK.freezeEveryWeeks === 0 ? 1 : 0;
    return { streakWeeks: weeks, streakFreezes: Math.min(STREAK.maxFreezes, s.streakFreezes + gain), usedFreeze: false };
  }
  if (s.streakFreezes > 0 && s.streakWeeks > 0) return { streakWeeks: s.streakWeeks, streakFreezes: s.streakFreezes - 1, usedFreeze: true };
  return { streakWeeks: 0, streakFreezes: s.streakFreezes, usedFreeze: false };
}

export type BadgeDef = { key: string; label: string; desc: string };
export const BADGES: BadgeDef[] = [
  { key: "first_forecast", label: "첫 예측", desc: "첫 예측을 남겼습니다" },
  { key: "resolved_10", label: "예측가 10", desc: "확정된 질문 10개에 예측" },
  { key: "resolved_50", label: "예측가 50", desc: "확정된 질문 50개에 예측" },
  { key: "resolved_100", label: "예측가 100", desc: "확정된 질문 100개에 예측" },
  { key: "sharpshooter", label: "정밀 사격", desc: "확정 20건 이상, 평균 Brier 0.15 미만" },
  { key: "contrarian_1", label: "역발상 1", desc: "군중과 반대로 가서 맞힘 1회" },
  { key: "contrarian_5", label: "역발상 5", desc: "군중과 반대로 가서 맞힘 5회" },
  { key: "contrarian_20", label: "역발상 20", desc: "군중과 반대로 가서 맞힘 20회" },
  { key: "streak_4", label: "4주 연속", desc: "4주 연속 주 3건 이상 예측" },
  { key: "streak_12", label: "12주 연속", desc: "12주 연속 주 3건 이상 예측" },
  { key: "streak_26", label: "26주 연속", desc: "26주 연속 주 3건 이상 예측" },
  ...LEAGUE.tiers.slice(1).map((t, i) => ({ key: `tier_${i + 1}`, label: `${t} 도달`, desc: `${t} 리그에 올랐습니다` })),
];
/** 분야 전문가 배지: 해당 분야 확정 10건 이상 + 평균 Brier 0.2 미만 (key: expert:<category>) */
export const EXPERT = { minResolved: 10, maxBrier: 0.2 } as const;

export function resolvedBadges(resolved: number, meanBrier: number | null): string[] {
  const out: string[] = [];
  if (resolved >= 10) out.push("resolved_10");
  if (resolved >= 50) out.push("resolved_50");
  if (resolved >= 100) out.push("resolved_100");
  if (resolved >= 20 && meanBrier !== null && meanBrier < 0.15) out.push("sharpshooter");
  return out;
}
export function contrarianBadges(hits: number): string[] {
  return [1, 5, 20].filter((n) => hits >= n).map((n) => `contrarian_${n}`);
}
export function streakBadges(best: number): string[] {
  return [4, 12, 26].filter((n) => best >= n).map((n) => `streak_${n}`);
}
