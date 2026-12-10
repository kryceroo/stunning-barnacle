import { notFound } from "next/navigation";
import { getPublicProfile, type PublicProfile } from "@/lib/gamification";
import { BadgeGrid, TierBadge } from "@/components/gamification/parts";
import { countApprovedHosted } from "@/lib/hosting/label";
import { formatBrier, formatDateKst } from "@/components/ui/format";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ name: string }> };

async function load(raw: string): Promise<PublicProfile | null> {
  let name = raw;
  try { name = decodeURIComponent(raw); } catch { /* 원문 사용 */ }
  return getPublicProfile(name);
}

export async function generateMetadata({ params }: Props) {
  const { name } = await params;
  let n = name;
  try { n = decodeURIComponent(name); } catch { /* noop */ }
  return { title: `${n} 프로필` };
}

export default async function PublicProfilePage({ params }: Props) {
  const { name } = await params;
  const p = await load(name);
  if (!p) notFound();
  const hosted = await countApprovedHosted(p.userId);
  const stats: [string, string][] = [
    ["레벨", `Lv.${p.progress.level}`],
    ["확정 질문 수", String(p.resolvedCount)],
    ["평균 브라이어", formatBrier(p.meanBrier)],
    ["연속 주", `${p.progress.streakWeeks}주`],
    ...(hosted > 0 ? [["출제한 질문", `${hosted}건`] as [string, string]] : []),
  ];
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold">{p.displayName}</h1>
        <TierBadge tier={p.progress.leagueTier} name={p.progress.leagueName} />
        <span className="text-xs text-zinc-500">가입일 {formatDateKst(p.joinedAt)}</span>
      </header>
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stats.map(([k, v]) => (
          <div key={k} className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
            <div className="text-xs text-zinc-500">{k}</div>
            <div className="mt-1 text-xl font-semibold tabular-nums">{v}</div>
          </div>
        ))}
      </section>
      <section>
        <h2 className="mb-2 font-medium">배지</h2>
        <BadgeGrid earned={p.badges} />
      </section>
    </div>
  );
}
