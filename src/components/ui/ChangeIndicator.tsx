import { formatChange } from "./format";

export function ChangeIndicator({ diff }: { diff: number | null | undefined }) {
  const { text, dir } = formatChange(diff);
  const color = dir === "up" ? "text-emerald-600 dark:text-emerald-400"
    : dir === "down" ? "text-red-600 dark:text-red-400" : "text-zinc-500";
  return <span className={`text-xs tabular-nums ${color}`}>{text}</span>;
}
