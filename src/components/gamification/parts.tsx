import { BADGES, EXPERT, LEAGUE, type BadgeDef } from "@/lib/gamification/rules";

const TIER_STYLE = [
  "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  "bg-zinc-200 text-zinc-800 dark:bg-zinc-700 dark:text-zinc-100",
  "bg-yellow-100 text-yellow-900 dark:bg-yellow-950 dark:text-yellow-200",
  "bg-teal-100 text-teal-900 dark:bg-teal-950 dark:text-teal-200",
  "bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200",
  "bg-violet-100 text-violet-900 dark:bg-violet-950 dark:text-violet-200",
];

export function TierBadge({ tier, name }: { tier: number; name?: string }) {
  return (
    <span data-testid="tier-badge" className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${TIER_STYLE[tier] ?? TIER_STYLE[0]}`}>
      {name ?? LEAGUE.tiers[tier] ?? LEAGUE.tiers[0]}
    </span>
  );
}

export function ProgressBar({ value, max, label }: { value: number; max: number; label: string }) {
  const pct = Math.min(100, Math.max(0, max > 0 ? (value / max) * 100 : 0));
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.min(value, max)} className="h-2 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
      <div className="h-full rounded-full bg-blue-600" style={{ width: `${pct}%` }} />
    </div>
  );
}

/** 전체 배지 + 전문가 배지. earned 에 없는 배지는 흐리게(미획득) 표시 */
export function BadgeGrid({ earned }: { earned: (BadgeDef & { earnedAt?: Date })[] }) {
  const have = new Map(earned.map((b) => [b.key, b]));
  const experts = earned.filter((b) => b.key.startsWith("expert:"));
  const all = [...BADGES.map((b) => ({ def: b, got: have.has(b.key) })), ...experts.map((b) => ({ def: b as BadgeDef, got: true }))];
  return (
    <ul data-testid="badge-grid" className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
      {all.map(({ def, got }) => (
        <li key={def.key} data-earned={got} title={def.desc}
          className={`rounded-lg border p-2.5 text-sm ${got ? "border-zinc-300 dark:border-zinc-700" : "border-dashed border-zinc-200 text-zinc-400 dark:border-zinc-800 dark:text-zinc-600"}`}>
          <div className="font-medium">{def.label}</div>
          <div className="mt-0.5 text-xs">{def.desc}</div>
          <span className="sr-only">{got ? "획득" : "미획득"}</span>
        </li>
      ))}
    </ul>
  );
}

export const EXPERT_NOTE = `분야 전문가 배지: 해당 분야 확정 ${EXPERT.minResolved}건 이상, 평균 브라이어 ${EXPERT.maxBrier} 미만`;
