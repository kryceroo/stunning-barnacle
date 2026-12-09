import type { Metadata } from "next";
import Link from "next/link";
import { and, asc, eq, inArray, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { aggregateSnapshots, CATEGORY_LABELS, categoryEnum, questions } from "@/db/schema";
import { listQuestions } from "@/lib/questions/queries";
import { computeAccuracy, type ResolvedInput } from "./accuracy";

export const metadata: Metadata = { title: "공개 대시보드" };
export const dynamic = "force-dynamic";

const pct = (p: number | null | undefined) => (p == null ? "–" : `${Math.round(p * 100)}%`);
const brierFmt = (b: number | null) => (b == null ? "–" : b.toFixed(3));
function change(c: number | null) {
  if (c == null) return <span className="text-zinc-400">–</span>;
  const pp = Math.round(c * 100);
  if (pp === 0) return <span className="text-zinc-500">0%p</span>;
  return <span className={pp > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}>{pp > 0 ? "+" : ""}{pp}%p</span>;
}

async function loadAccuracy() {
  const resolved = await db
    .select({ id: questions.id, closeAt: questions.closeAt, outcome: questions.outcome })
    .from(questions)
    .where(and(eq(questions.status, "resolved"), isNotNull(questions.outcome)));
  if (resolved.length === 0) return computeAccuracy([]);
  const snaps = await db
    .select({ questionId: aggregateSnapshots.questionId, mean: aggregateSnapshots.mean, elite: aggregateSnapshots.elite, createdAt: aggregateSnapshots.createdAt })
    .from(aggregateSnapshots)
    .where(inArray(aggregateSnapshots.questionId, resolved.map((r) => r.id)))
    .orderBy(asc(aggregateSnapshots.createdAt));
  const byQ = new Map<string, ResolvedInput["snapshots"]>();
  for (const s of snaps) {
    const arr = byQ.get(s.questionId) ?? [];
    arr.push({ mean: s.mean, elite: s.elite, createdAt: s.createdAt });
    byQ.set(s.questionId, arr);
  }
  return computeAccuracy(resolved.map((r) => ({ closeAt: r.closeAt, outcome: r.outcome as boolean, snapshots: byQ.get(r.id) ?? [] })));
}

export default async function DashboardPage() {
  const [open, acc] = await Promise.all([listQuestions({ status: "open", limit: 200 }), loadAccuracy()]);

  return (
    <div className="space-y-10">
      <header>
        <h1 className="text-2xl font-bold">공개 대시보드</h1>
        <p className="mt-1 text-sm text-zinc-500">진행 중인 질문의 집계 확률과, 판정이 끝난 질문에 대한 집계의 정확도 기록입니다.</p>
      </header>

      <section aria-labelledby="open-h">
        <h2 id="open-h" className="text-lg font-semibold">진행 중 질문</h2>
        {open.length === 0 && <p className="mt-2 text-sm text-zinc-500">진행 중인 질문이 없습니다.</p>}
        {categoryEnum.enumValues.map((cat) => {
          const rows = open.filter((q) => q.category === cat);
          if (rows.length === 0) return null;
          return (
            <div key={cat} className="mt-5">
              <h3 className="mb-1 text-sm font-semibold text-zinc-600 dark:text-zinc-400">{CATEGORY_LABELS[cat]}</h3>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[32rem] text-sm">
                  <thead className="text-left text-xs text-zinc-500">
                    <tr><th className="py-1 pr-2 font-normal">질문</th><th className="px-2 text-right font-normal">평균</th><th className="px-2 text-right font-normal">정예</th><th className="px-2 text-right font-normal">24h 변화</th><th className="pl-2 text-right font-normal">예측자</th></tr>
                  </thead>
                  <tbody>
                    {rows.map((q) => (
                      <tr key={q.id} className="border-t border-zinc-200 dark:border-zinc-800">
                        <td className="py-1.5 pr-2"><Link href={`/questions/${q.slug}`} className="hover:underline">{q.title}</Link></td>
                        <td className="px-2 text-right tabular-nums">{pct(q.aggregate?.mean)}</td>
                        <td className="px-2 text-right tabular-nums">{pct(q.aggregate?.elite)}</td>
                        <td className="px-2 text-right tabular-nums">{change(q.change24h)}</td>
                        <td className="pl-2 text-right tabular-nums">{q.aggregate?.forecasterCount ?? 0}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })}
      </section>

      <section aria-labelledby="acc-h">
        <h2 id="acc-h" className="text-lg font-semibold">정확도 기록</h2>
        <p className="mt-1 text-sm text-zinc-500">판정 완료 질문 {acc.questions}개 · 마감 직전 집계 기준 · 브라이어 점수는 낮을수록 좋고 0.25 는 모든 질문에 50% 로 답한 경우입니다.</p>
        {acc.questions === 0 ? (
          <p className="mt-2 text-sm text-zinc-500">아직 판정된 질문이 없습니다.</p>
        ) : (
          <>
            <dl className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded border border-zinc-200 p-3 dark:border-zinc-800"><dt className="text-xs text-zinc-500">평균 예측 브라이어</dt><dd className="text-xl font-bold tabular-nums">{brierFmt(acc.meanBrier)}</dd></div>
              <div className="rounded border border-zinc-200 p-3 dark:border-zinc-800"><dt className="text-xs text-zinc-500">정예 예측 브라이어 ({acc.eliteQuestions}개 질문)</dt><dd className="text-xl font-bold tabular-nums">{brierFmt(acc.eliteBrier)}</dd></div>
              <div className="rounded border border-zinc-200 p-3 dark:border-zinc-800"><dt className="text-xs text-zinc-500">같은 질문의 평균 예측 브라이어</dt><dd className="text-xl font-bold tabular-nums">{brierFmt(acc.meanBrierOnEliteSet)}</dd></div>
            </dl>
            <h3 className="mt-6 text-sm font-semibold">보정(calibration) 표 — 평균 예측 기준</h3>
            <div className="mt-1 overflow-x-auto">
              <table className="w-full min-w-[24rem] text-sm">
                <thead className="text-left text-xs text-zinc-500"><tr><th className="py-1 font-normal">예측 확률 구간</th><th className="text-right font-normal">질문 수</th><th className="text-right font-normal">실제 YES</th><th className="text-right font-normal">실제 YES 비율</th></tr></thead>
                <tbody>
                  {acc.bins.map((b) => (
                    <tr key={b.lo} className="border-t border-zinc-200 dark:border-zinc-800">
                      <td className="py-1">{b.lo}–{b.hi}%</td>
                      <td className="text-right tabular-nums">{b.count}</td>
                      <td className="text-right tabular-nums">{b.yes}</td>
                      <td className="text-right tabular-nums">{b.yesRate == null ? "–" : `${Math.round(b.yesRate * 100)}%`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-xs text-zinc-500">구간별 표본이 적으면 비율이 크게 흔들릴 수 있습니다.</p>
          </>
        )}
      </section>
    </div>
  );
}
