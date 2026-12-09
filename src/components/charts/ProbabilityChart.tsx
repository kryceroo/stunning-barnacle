/**
 * [계약] 확률 추이 차트 — 담당: 팀원4 (팀원2 질문 상세, 팀원4 위젯·대시보드에서 사용)
 * 서버 컴포넌트로도 쓸 수 있게 순수 SVG. 의존 라이브러리 없음.
 */
import type { AggregatePoint } from "@/lib/scoring";

export type ProbabilityChartProps = {
  points: AggregatePoint[];
  /** 기본 true: 정예 예측선도 그림 */
  showElite?: boolean;
  height?: number;
  /** 판정 결과 표시 (resolved 일 때) */
  outcome?: boolean | null;
  compact?: boolean;
};

export function ProbabilityChart({ points }: ProbabilityChartProps) {
  return <div className="text-sm text-zinc-500">[차트 준비 중 — 팀원4] 데이터 {points.length}개</div>;
}
