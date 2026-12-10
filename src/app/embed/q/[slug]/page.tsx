import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProbabilityChart } from "@/components/charts/ProbabilityChart";
import { getQuestionBySlug } from "@/lib/questions/queries";
import { getAggregateHistory, getCurrentAggregate } from "@/lib/scoring";
import { siteOrigin } from "@/lib/site";
import { getHostLabels } from "@/lib/hosting/label";

export const metadata: Metadata = { title: "예측 위젯", robots: { index: false } };
export const dynamic = "force-dynamic";

const pct = (p: number | null | undefined) => (p == null ? "–" : `${Math.round(p * 100)}%`);

/** iframe 용 위젯 — 헤더 없음. 프레임 허용 헤더는 next.config.ts (/embed/:path*) 에서 설정 */
export default async function EmbedPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const q = await getQuestionBySlug(slug);
  if (!q || q.status === "draft") notFound();
  const [agg, history] = await Promise.all([getCurrentAggregate(q.id), getAggregateHistory(q.id)]);
  const hostName = (await getHostLabels([q.id])).get(q.id);
  const origin = await siteOrigin();

  return (
    <div className="mx-auto max-w-xl p-3 text-zinc-900 dark:text-zinc-100">
      <h1 className="text-base font-semibold leading-snug">{q.title}</h1>
      {hostName && <div className="mt-1 text-xs text-zinc-500">출제: {hostName}</div>}
      <div className="mt-2 flex gap-6">
        <div>
          <div className="text-xs text-zinc-500">평균 예측</div>
          <div className="text-2xl font-bold text-blue-700 dark:text-blue-300">{pct(agg?.mean)}</div>
        </div>
        <div>
          <div className="text-xs text-zinc-500">정예 예측</div>
          <div className="text-2xl font-bold text-amber-600 dark:text-amber-400">{pct(agg?.elite)}</div>
        </div>
        <div>
          <div className="text-xs text-zinc-500">예측자</div>
          <div className="text-2xl font-bold">{agg?.forecasterCount ?? 0}</div>
        </div>
      </div>
      <div className="mt-2">
        <ProbabilityChart points={history} compact outcome={q.outcome} />
      </div>
      <a href={`${origin}/questions/${encodeURIComponent(q.slug)}`} target="_blank" rel="noopener"
        className="mt-2 inline-block text-xs text-blue-700 underline dark:text-blue-300">
        국제정세 예측에서 보기
      </a>
    </div>
  );
}
