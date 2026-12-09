/** [계약] 질문 조회 — 담당: 팀원1 */
import type { Category, Question, QuestionStatus } from "@/db/schema";
import type { AggregateNow } from "@/lib/scoring";

export type QuestionListItem = Pick<Question,
  "id" | "slug" | "title" | "category" | "status" | "closeAt" | "resolveBy" | "outcome"> & {
  aggregate: AggregateNow | null;
  /** 24시간 전 대비 평균 확률 변화 (0~1 차이), 없으면 null */
  change24h: number | null;
};

export async function listQuestions(opts: {
  status?: QuestionStatus | QuestionStatus[]; category?: Category; limit?: number; offset?: number;
}): Promise<QuestionListItem[]> { void opts; throw new Error("TODO 팀원1"); }

/** draft 는 반환하지 않음 (관리자 화면은 팀원3이 별도 조회) */
export async function getQuestionBySlug(slug: string): Promise<Question | null> { void slug; throw new Error("TODO 팀원1"); }
