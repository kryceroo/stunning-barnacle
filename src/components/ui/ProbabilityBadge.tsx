import { formatPercent } from "./format";

/** 확률(0~1) 배지. size=lg 는 카드·상세의 큰 숫자 */
export function ProbabilityBadge({ value, size = "md", label }: {
  value: number | null | undefined; size?: "md" | "lg"; label?: string;
}) {
  const big = size === "lg";
  return (
    <span className="inline-flex flex-col leading-none">
      {label && <span className="mb-1 text-[11px] text-zinc-500">{label}</span>}
      <span className={`font-semibold tabular-nums ${big ? "text-4xl" : "text-lg"}`}>
        {formatPercent(value)}
      </span>
    </span>
  );
}
