/**
 * [계약] 확률 추이 차트 — 담당: 팀원4 (팀원2 질문 상세, 팀원4 위젯·대시보드에서 사용)
 * 서버 컴포넌트로도 쓸 수 있게 순수 SVG. 의존 라이브러리 없음.
 */
import type { AggregatePoint } from "@/lib/scoring";
import { buildSeries, formatDate, makeLayout, pct, yScale } from "./geometry";

export type ProbabilityChartProps = {
  points: AggregatePoint[];
  /** 기본 true: 정예 예측선도 그림 */
  showElite?: boolean;
  height?: number;
  /** 판정 결과 표시 (resolved 일 때) */
  outcome?: boolean | null;
  compact?: boolean;
};

export function ProbabilityChart({ points, showElite = true, height, outcome = null, compact = false }: ProbabilityChartProps) {
  const h = height ?? (compact ? 120 : 260);
  if (points.length === 0) {
    return (
      <div className="flex items-center justify-center rounded border border-dashed border-zinc-300 text-sm text-zinc-500 dark:border-zinc-700" style={{ height: h }}>
        아직 집계된 예측이 없습니다.
      </div>
    );
  }
  const l = makeLayout(h, compact);
  const s = buildSeries(points, l);
  const last = s.last!;
  const y50 = yScale(0.5, l);
  const plotRight = l.width - l.right;
  const showE = showElite && s.elite !== "";
  const ticks = compact ? [] : [0, 0.25, 0.5, 0.75, 1];
  const single = points.length === 1;
  const outcomeText = outcome === true ? "결과: YES" : outcome === false ? "결과: NO" : null;

  return (
    <figure className="w-full text-zinc-700 dark:text-zinc-300" aria-label="확률 추이 차트">
      <svg viewBox={`0 0 ${l.width} ${h}`} className="h-auto w-full" role="img" style={{ maxHeight: h }}>
        <title>{`평균 예측 ${pct(last.mean)}${last.elite !== null ? `, 정예 예측 ${pct(last.elite)}` : ""}`}</title>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={l.left} x2={plotRight} y1={yScale(t, l)} y2={yScale(t, l)} stroke="currentColor" strokeOpacity={t === 0 || t === 1 ? 0.25 : 0.1} />
            <text x={l.left - 4} y={yScale(t, l) + 3} textAnchor="end" fontSize="10" fill="currentColor" fillOpacity={0.7}>{Math.round(t * 100)}%</text>
          </g>
        ))}
        {/* 50% 기준선 */}
        <line x1={l.left} x2={plotRight} y1={y50} y2={y50} stroke="currentColor" strokeOpacity={0.35} strokeDasharray="2 3" />
        {showE && <path d={s.elite} fill="none" className="stroke-amber-500" strokeWidth={2} strokeDasharray="5 4" strokeLinejoin="round" />}
        <path d={s.mean} fill="none" className="stroke-blue-600 dark:stroke-blue-400" strokeWidth={2.5} strokeLinejoin="round" />
        {single && <circle cx={last.x} cy={last.y} r={4} className="fill-blue-600 dark:fill-blue-400" />}
        <circle cx={last.x} cy={last.y} r={3} className="fill-blue-600 dark:fill-blue-400" />
        <text x={last.x + 6} y={last.y + 4} fontSize={compact ? 12 : 13} fontWeight={700} className="fill-blue-700 dark:fill-blue-300">{pct(last.mean)}</text>
        {showE && s.lastElite && (
          <text x={s.lastElite.x + 6} y={s.lastElite.y + (Math.abs(s.lastElite.y - last.y) < 14 ? (s.lastElite.y >= last.y ? 14 : -6) : 4)} fontSize="11" fontWeight={600} className="fill-amber-600 dark:fill-amber-400">{pct(s.lastElite.value)}</text>
        )}
        {!compact && !single && (
          <>
            <text x={l.left} y={h - 6} fontSize="10" fill="currentColor" fillOpacity={0.7}>{formatDate(s.domain[0])}</text>
            <text x={plotRight} y={h - 6} textAnchor="end" fontSize="10" fill="currentColor" fillOpacity={0.7}>{formatDate(s.domain[1])}</text>
          </>
        )}
        {outcomeText && (
          <text x={plotRight - 4} y={l.top + 14} textAnchor="end" fontSize="12" fontWeight={700} className={outcome ? "fill-emerald-600 dark:fill-emerald-400" : "fill-rose-600 dark:fill-rose-400"}>{outcomeText}</text>
        )}
      </svg>
      {single && <figcaption className="mt-1 text-xs text-zinc-500">예측이 더 쌓이면 추이가 표시됩니다.</figcaption>}
      {!compact && !single && (
        <figcaption className="mt-1 flex gap-4 text-xs text-zinc-500">
          <span><span className="mr-1 inline-block h-0.5 w-4 bg-blue-600 align-middle dark:bg-blue-400" />평균</span>
          {showE && <span><span className="mr-1 inline-block w-4 border-t-2 border-dashed border-amber-500 align-middle" />정예</span>}
          <span>점선(회색) 50%</span>
        </figcaption>
      )}
    </figure>
  );
}
