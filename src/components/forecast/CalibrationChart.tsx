import { buildCalibrationPoints, CALIB_BOX as B, diagonalLine, type CalibInput } from "./accuracy";

/** 보정 그래프(대각선 대비 구간별 점) + 표. 건수 3 미만 구간은 흐리게. */
export function CalibrationChart({ bins }: { bins: CalibInput[] }) {
  if (bins.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-zinc-300 py-8 text-center text-sm text-zinc-500 dark:border-zinc-700">
        판정된 질문이 생기면 보정 표가 표시됩니다.
      </p>
    );
  }
  const pts = buildCalibrationPoints(bins);
  const d = diagonalLine();
  const innerW = B.width - B.left - B.right;
  const innerH = B.height - B.top - B.bottom;
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
      <svg viewBox={`0 0 ${B.width} ${B.height}`} className="w-full max-w-xs shrink-0" role="img"
        aria-label="보정 그래프. 점이 대각선에 가까울수록 예측 확률과 실제 결과가 일치합니다.">
        <rect x={B.left} y={B.top} width={innerW} height={innerH} fill="none" className="stroke-zinc-200 dark:stroke-zinc-800" />
        {[0, 0.5, 1].map((v) => (
          <g key={v}>
            <text x={B.left - 6} y={B.top + (1 - v) * innerH + 4} textAnchor="end" className="fill-zinc-500 text-[10px]">{v * 100}%</text>
            <text x={B.left + v * innerW} y={B.height - 20} textAnchor="middle" className="fill-zinc-500 text-[10px]">{v * 100}%</text>
          </g>
        ))}
        <line {...d} strokeDasharray="4 3" className="stroke-zinc-400" />
        {pts.map((p) => (
          <circle key={p.bin} cx={p.x} cy={p.y} r={p.radius} className="fill-blue-600" opacity={p.faded ? 0.25 : 0.9}>
            <title>{`${p.label}: ${p.forecasts}건, 실제 YES ${Math.round(p.observedRate * 100)}%`}</title>
          </circle>
        ))}
        <text x={B.left + innerW / 2} y={B.height - 4} textAnchor="middle" className="fill-zinc-500 text-[10px]">내가 입력한 확률 (구간 평균)</text>
        <text transform={`translate(10 ${B.top + innerH / 2}) rotate(-90)`} textAnchor="middle" className="fill-zinc-500 text-[10px]">실제 YES 비율</text>
      </svg>
      <div className="min-w-0 flex-1 overflow-x-auto">
        <table className="w-full text-sm">
          <caption className="sr-only">확률 구간별 보정 표</caption>
          <thead className="border-b border-zinc-200 text-left text-xs text-zinc-500 dark:border-zinc-800">
            <tr><th scope="col" className="py-1">구간</th><th scope="col" className="text-right">건수</th><th scope="col" className="text-right">평균 예측</th><th scope="col" className="text-right">실제 YES</th></tr>
          </thead>
          <tbody>
            {pts.map((p) => (
              <tr key={p.bin} className={p.faded ? "text-zinc-400 dark:text-zinc-600" : ""}>
                <th scope="row" className="py-1 text-left font-normal">{p.label}</th>
                <td className="text-right tabular-nums">{p.forecasts}</td>
                <td className="text-right tabular-nums">{Math.round(p.meanForecast * 100)}%</td>
                <td className="text-right tabular-nums">{Math.round(p.observedRate * 100)}%</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-1 text-xs text-zinc-500">건수가 3건 미만인 구간은 흐리게 표시합니다(우연의 영향이 큼).</p>
      </div>
    </div>
  );
}
