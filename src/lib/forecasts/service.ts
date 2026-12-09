/** [계약] 예측 제출·조회 — 담당: 팀원1 */
import type { Forecast } from "@/db/schema";

export type SubmitForecastInput = { userId: string; questionId: string; probability: number; rationale?: string };
export type SubmitForecastResult =
  | { ok: true; forecast: Forecast }
  | { ok: false; error: "not_open" | "invalid_probability" | "rationale_too_long" | "rate_limited" | "banned" | "compliance"; message: string };

/**
 * 검증: 질문 status=open && openAt<=now<closeAt, 정수 1~99, 근거 ≤280자,
 * 같은 질문 1분에 3회 초과 금지, 차단 사용자 금지, 근거에 금칙어(팀원4 checkUserText) 금지.
 * 성공 시 recordAggregateSnapshot 호출.
 */
export async function submitForecast(input: SubmitForecastInput): Promise<SubmitForecastResult> { void input; throw new Error("TODO 팀원1"); }

/** 해당 사용자의 이 질문 예측 이력, 오래된 순 */
export async function getUserForecastHistory(questionId: string, userId: string): Promise<Forecast[]> { void questionId; void userId; throw new Error("TODO 팀원1"); }

/** 최근 근거 코멘트 (공개 닉네임 포함), 최신 순 */
export async function getRecentRationales(questionId: string, limit?: number): Promise<
  { displayName: string; probability: number; rationale: string; createdAt: Date }[]
> { void questionId; void limit; throw new Error("TODO 팀원1"); }

/** 사용자의 모든 질문별 현재 예측 + 점수 (마이페이지용) */
export async function getUserPortfolio(userId: string): Promise<{
  questionId: string; slug: string; title: string; status: string;
  probability: number; outcome: boolean | null; brier: number | null; updatedAt: Date;
}[]> { void userId; throw new Error("TODO 팀원1"); }
