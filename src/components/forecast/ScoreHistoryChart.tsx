import { buildHistoryGeometry, HISTORY_BOX as B } from "./accuracy";

/** 판정 순서별 누적 평균 브라이어 꺾은선 (순수 SVG). 낮을수록(아래쪽) 정확. */
export function ScoreHistoryChart({ values }: { values: number[] }) {
  if (values.length < 2) {
    return (
      <p className="rounded-lg border border-dashed border-zinc-300 py-8 text-center text-sm text-zinc-500 dark:border-zinc-700">
        판정된 질문이 2건 이상 쌓이면 점수 추이 그래프가 표시됩니다. (현재 {values.length}건)
      </p>
    );
  }
  const g = buildHistoryGeometry(values);
  const ticks = [0, 0.25, g.yMax].filter((v, i, a) => a.indexOf(v) === i);
  const yOf = (v: number) => B.top + (1 - v / g.yMax) * (B.height - B.top - B.bottom);
  const lastValue = values[values.length - 1];
  return (
    <figure>
      <svg viewBox={`0 0 ${B.width} ${B.height}`} className="w-full max-w-xl" role="img"
        aria-label={`판정 순서별 누적 평균 브라이어. 첫 판정 ${values[0].toFixed(3)}에서 최근 ${lastValue.toFixed(3)}. 낮을수록 정확합니다.`}>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={B.left} x2={B.width - B.right} y1={yOf(v)} y2={yOf(v)} className="stroke-zinc-200 dark:stroke-zinc-800" />
            <text x={B.left - 6} y={yOf(v) + 4} textAnchor="end" className="fill-zinc-500 text-[10px]">{v.toFixed(2)}</text>
          </g>
        ))}
        <line x1={B.left} x2={B.width - B.right} y1={g.baselineY} y2={g.baselineY} strokeDasharray="4 3" className="stroke-zinc-400" />
        <text x={B.width - B.right} y={g.baselineY - 4} textAnchor="end" className="fill-zinc-500 text-[10px]">0.25 (50% 찍기)</text>
        <path d={g.path} fill="none" strokeWidth={2} className="stroke-blue-600" />
        {g.dots.length <= 60 && g.dots.map((d) => <circle key={d.index} cx={d.x} cy={d.y} r={2.5} className="fill-blue-600" />)}
        {g.last && (
          <text x={g.last.x + 6} y={g.last.y - 6} className="fill-blue-700 text-[11px] font-semibold dark:fill-blue-400">{lastValue.toFixed(3)}</text>
        )}
        <text x={B.left} y={B.height - 8} className="fill-zinc-500 text-[10px]">판정 순서 →  (1 ~ {values.length}번째)</text>
        <text x={B.width - B.right} y={B.height - 8} textAnchor="end" className="fill-zinc-500 text-[10px]">아래쪽일수록 정확</text>
      </svg>
      <figcaption className="text-xs text-zinc-500">세로축: 누적 평균 브라이어 (낮을수록 좋음, 아래쪽이 좋음). 점선 아래면 50% 찍기보다 정확합니다.</figcaption>
    </figure>
  );
}
