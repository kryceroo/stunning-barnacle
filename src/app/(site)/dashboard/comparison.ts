/** 외부 전망 대비 정확도 비교 — 순수 함수 */
import { computeAccuracy, snapshotBeforeClose, type AccuracyReport, type ResolvedInput } from "./accuracy";

export type BenchmarkInput = { questionId: string; source: string; probability: number };
export type ComparisonQuestion = ResolvedInput & { questionId: string };

export type SourceComparison = {
  source: string;
  /** 우리 집계(마감 직전)와 이 출처 값이 모두 있는 판정 질문 수 */
  questions: number;
  benchmarkBrier: number | null;
  meanBrier: number | null;
  /** 위 질문 중 정예 값도 있는 질문 수 — 정예 비교는 이 부분집합에서만 */
  eliteQuestions: number;
  eliteBrier: number | null;
  benchmarkBrierOnEliteSet: number | null;
  meanBrierOnEliteSet: number | null;
};

const sq = (p: number, o: boolean) => (p - (o ? 1 : 0)) ** 2;
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/**
 * 출처별로 "같은 질문 집합"에서 평균 브라이어를 비교한다.
 * 질문 집합 = 판정 완료 ∧ 마감 직전 우리 스냅샷 존재 ∧ 해당 출처 값 존재.
 * 한 (질문, 출처)에 값이 여럿이면 입력 중 마지막을 쓴다(getClosingBenchmarks 가 이미 1건으로 준다).
 * 질문 수 내림차순, 같으면 출처명 순.
 */
export function compareSources(questions: ComparisonQuestion[], benchmarks: BenchmarkInput[]): SourceComparison[] {
  const byId = new Map(questions.map((q) => [q.questionId, q]));
  const bySource = new Map<string, Map<string, number>>();
  for (const b of benchmarks) {
    if (!byId.has(b.questionId) || !Number.isFinite(b.probability)) continue;
    const m = bySource.get(b.source) ?? new Map<string, number>();
    m.set(b.questionId, b.probability);
    bySource.set(b.source, m);
  }
  const out: SourceComparison[] = [];
  for (const [source, probs] of bySource) {
    const bench: number[] = [], mean: number[] = [], benchE: number[] = [], meanE: number[] = [], elite: number[] = [];
    for (const [qid, p] of probs) {
      const q = byId.get(qid)!;
      const s = snapshotBeforeClose(q.snapshots, q.closeAt);
      if (!s) continue;
      bench.push(sq(p, q.outcome));
      mean.push(sq(s.mean, q.outcome));
      if (s.elite !== null) {
        benchE.push(sq(p, q.outcome));
        meanE.push(sq(s.mean, q.outcome));
        elite.push(sq(s.elite, q.outcome));
      }
    }
    if (bench.length === 0) continue;
    out.push({
      source, questions: bench.length, benchmarkBrier: avg(bench), meanBrier: avg(mean),
      eliteQuestions: elite.length, eliteBrier: avg(elite),
      benchmarkBrierOnEliteSet: avg(benchE), meanBrierOnEliteSet: avg(meanE),
    });
  }
  return out.sort((a, b) => b.questions - a.questions || a.source.localeCompare(b.source));
}

export type ComparisonReport = { resolvedQuestions: number; ours: AccuracyReport; sources: SourceComparison[] };

export function buildComparison(questions: ComparisonQuestion[], benchmarks: BenchmarkInput[]): ComparisonReport {
  return { resolvedQuestions: questions.length, ours: computeAccuracy(questions), sources: compareSources(questions, benchmarks) };
}
