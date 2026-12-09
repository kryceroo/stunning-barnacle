import { loadComparison } from "@/app/(site)/dashboard/comparison-data";
import { optionsResponse, withApiKey } from "../_lib/auth";

export function OPTIONS() { return optionsResponse(); }

/** GET /api/v1/accuracy — 우리 평균·정예 vs 외부 비교 확률의 출처별 평균 브라이어 */
export const GET = withApiKey(async () => {
  const { ours, sources, resolvedQuestions } = await loadComparison();
  return Response.json({
    resolvedQuestions,
    basis: "마감 직전 집계 / 마감 직전 외부 관측값. 브라이어는 낮을수록 좋음.",
    ours: {
      questions: ours.questions, meanBrier: ours.meanBrier,
      eliteQuestions: ours.eliteQuestions, eliteBrier: ours.eliteBrier,
    },
    benchmarks: sources.map((s) => ({
      source: s.source,
      comparableQuestions: s.questions,
      benchmarkBrier: s.benchmarkBrier,
      ourMeanBrier: s.meanBrier,
      eliteComparableQuestions: s.eliteQuestions,
      ourEliteBrier: s.eliteBrier,
      benchmarkBrierOnEliteSet: s.benchmarkBrierOnEliteSet,
      ourMeanBrierOnEliteSet: s.meanBrierOnEliteSet,
    })),
  });
});
