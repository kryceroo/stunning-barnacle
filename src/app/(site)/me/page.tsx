import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { getUserStats } from "@/lib/scoring";
import { getUserPortfolio } from "@/lib/forecasts/service";
import { formatBrier, formatDateKst } from "@/components/ui/format";

export const dynamic = "force-dynamic";
export const metadata = { title: "내 예측" };

const STATUS_LABEL: Record<string, string> = {
  open: "진행 중", closed: "마감", resolved: "판정 완료", annulled: "무효",
};

export default async function MePage() {
  const user = await requireUser();
  const [stats, portfolio] = await Promise.all([getUserStats(user.id), getUserPortfolio(user.id)]);

  const cards: [string, string][] = [
    ["예측한 질문", String(stats.questionsForecasted)],
    ["판정된 질문", String(stats.questionsScored)],
    ["평균 브라이어", formatBrier(stats.meanBrier)],
    ["전체 순위", stats.rankAll != null ? `${stats.rankAll}위` : "–"],
  ];

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-2xl font-semibold">{user.displayName}</h1>
        <p className="text-sm text-zinc-500">{user.email}</p>
      </header>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {cards.map(([k, v]) => (
          <div key={k} className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
            <div className="text-xs text-zinc-500">{k}</div>
            <div className="mt-1 text-xl font-semibold tabular-nums">{v}</div>
          </div>
        ))}
      </section>
      <p className="-mt-3 text-xs text-zinc-500">브라이어는 낮을수록 정확하며 50% 찍기 = 0.250 입니다. 순위는 판정 질문 5개 이상부터 부여됩니다.</p>

      <section>
        <h2 className="mb-2 font-medium">내 예측 포트폴리오</h2>
        {portfolio.length === 0 ? (
          <p className="rounded-lg border border-dashed border-zinc-300 py-10 text-center text-sm text-zinc-500 dark:border-zinc-700">
            아직 예측한 질문이 없습니다. <Link href="/" className="underline">질문 둘러보기</Link>
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[34rem] text-sm">
              <caption className="sr-only">내 예측 포트폴리오</caption>
              <thead className="border-b border-zinc-200 text-left text-xs text-zinc-500 dark:border-zinc-800">
                <tr>
                  <th scope="col" className="py-2">질문</th><th scope="col">상태</th><th scope="col" className="text-right">내 예측</th>
                  <th scope="col" className="text-right">결과</th><th scope="col" className="text-right">브라이어</th><th scope="col" className="text-right">갱신일</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-900">
                {portfolio.map((p) => (
                  <tr key={p.questionId}>
                    <td className="py-2 pr-2"><Link href={`/questions/${p.slug}`} className="hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600">{p.title}</Link></td>
                    <td className="whitespace-nowrap pr-2">{STATUS_LABEL[p.status] ?? p.status}</td>
                    <td className="text-right tabular-nums">{p.probability}%</td>
                    <td className="text-right">{p.outcome == null ? "–" : p.outcome ? "YES" : "NO"}</td>
                    <td className="text-right tabular-nums">{formatBrier(p.brier)}</td>
                    <td className="whitespace-nowrap text-right text-xs text-zinc-500">{formatDateKst(p.updatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rounded-lg bg-zinc-100 p-4 text-sm text-zinc-700 dark:bg-zinc-900 dark:text-zinc-300">
        <h2 className="mb-1 font-medium">경품 수령 안내</h2>
        시즌 정확도 상위자에게는 경품이 제공됩니다(추첨 아님). 본인인증은 경품 수령 단계에서만 요구되며,
        평소 예측 활동에는 필요하지 않습니다.
        {user.identityVerifiedAt && <span> 본인인증 완료: {formatDateKst(user.identityVerifiedAt)}</span>}
      </section>
    </div>
  );
}
