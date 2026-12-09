/** [계약] 외부 비교 확률 — 담당: 팀원3. 정확도 비교표(팀원4)가 getClosingBenchmarks 호출 */
import type { Benchmark } from "@/db/schema";

/** probability 는 0~1. url 은 http(s)만 */
export async function addBenchmark(input: {
  questionId: string; source: string; probability: number; observedAt: Date; url?: string; note?: string; createdBy: string;
}): Promise<{ ok: true; id: string } | { ok: false; message: string }> { void input; throw new Error("TODO 팀원3"); }

export async function deleteBenchmark(id: string): Promise<void> { void id; throw new Error("TODO 팀원3"); }

/** 질문의 비교 확률, 관측 시각 오름차순 */
export async function listBenchmarks(questionId: string): Promise<Benchmark[]> { void questionId; throw new Error("TODO 팀원3"); }

/** 각 (질문, 출처)별로 해당 질문 closeAt 이전 마지막 관측값 */
export async function getClosingBenchmarks(questionIds: string[]): Promise<
  { questionId: string; source: string; probability: number; observedAt: Date }[]
> { void questionIds; throw new Error("TODO 팀원3"); }
