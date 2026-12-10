import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import { getQuestionForViewer } from "@/lib/questions/queries";
import { getAggregateHistory, getCurrentAggregate } from "@/lib/scoring";
import { getRecentRationales, getUserForecastHistory } from "@/lib/forecasts/service";
import { canDispute } from "@/lib/admin/disputes";
import { db } from "@/db";
import { questionScores } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { ProbabilityChart } from "@/components/charts/ProbabilityChart";
import { EmbedCode } from "@/components/charts/EmbedCode";
import { siteOrigin } from "@/lib/site";
import { ShareButton } from "@/components/forecast/ShareButton";
import { ForecastForm } from "@/components/forecast/ForecastForm";
import { DisputeForm } from "@/components/forecast/DisputeForm";
import { CategoryChip } from "@/components/ui/CategoryChip";
import { ProbabilityBadge } from "@/components/ui/ProbabilityBadge";
import { formatBrier, formatDateKst, formatDateTimeKst } from "@/components/ui/format";
import { getHostLabels } from "@/lib/hosting/label";
import { ReportForm } from "@/components/forecast/ReportForm";
import { reportQuestionAction, submitDisputeAction, submitForecastAction } from "./actions";

export const dynamic = "force-dynamic";

const isPastClose = (d: Date) => d.getTime() <= Date.now();

export { generateQuestionMetadata as generateMetadata } from "./metadata";

export default async function QuestionPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const user = await getCurrentUser();
  const q = await getQuestionForViewer(slug, user ? { id: user.id, role: user.role } : null);
  if (!q) notFound();

  const loggedIn = !!user && !user.banned;
  const [aggregate, points, rationales, history] = await Promise.all([
    getCurrentAggregate(q.id),
    getAggregateHistory(q.id),
    getRecentRationales(q.id, 20),
    loggedIn ? getUserForecastHistory(q.id, user!.id) : Promise.resolve([]),
  ]);

  const resolved = q.status === "resolved" && q.outcome != null;
  const closed = q.status !== "open" || isPastClose(q.closeAt);
  const myCurrent = history.length ? history[history.length - 1].probability : null;

  let myBrier: number | null = null;
  let dispute: Awaited<ReturnType<typeof canDispute>> | null = null;
  if (loggedIn && resolved) {
    const [row] = await db.select({ brier: questionScores.brier }).from(questionScores)
      .where(and(eq(questionScores.questionId, q.id), eq(questionScores.userId, user!.id))).limit(1);
    myBrier = row?.brier ?? null;
    dispute = await canDispute(q.id, user!.id);
  }

  const hostName = (await getHostLabels([q.id])).get(q.id);
  const origin = await siteOrigin();
  const shareText = aggregate?.mean != null
    ? `${q.title} — 현재 평균 예측 ${Math.round(aggregate.mean * 100)}%`
    : q.title;

  const meta: [string, string][] = [
    ["예측 마감", formatDateKst(q.closeAt)],
    ["판정 예정일", formatDateKst(q.resolveBy)],
  ];

  return (
    <article className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <CategoryChip category={q.category} />
          {hostName && <span className="text-xs text-zinc-500" data-testid="host-label">출제: {hostName}</span>}
        </div>
        <h1 className="text-2xl font-semibold leading-snug">{q.title}</h1>
        {q.description && <p className="whitespace-pre-line text-sm text-zinc-600 dark:text-zinc-400">{q.description}</p>}
        <div><ShareButton title={q.title} text={shareText} url={`${origin}/questions/${q.slug}`} /></div>
      </header>

      {resolved && (
        <section className="rounded-lg border border-zinc-300 bg-zinc-50 p-4 dark:border-zinc-700 dark:bg-zinc-900">
          <h2 className="text-sm font-medium">판정 결과</h2>
          <p className="mt-1 text-2xl font-semibold">{q.outcome ? "YES" : "NO"}</p>
          {q.resolvedAt && <p className="text-xs text-zinc-500">판정일 {formatDateKst(q.resolvedAt)}</p>}
          {q.resolutionNote && <p className="mt-2 text-sm">{q.resolutionNote}</p>}
          {loggedIn && (
            <p className="mt-3 text-sm">
              내 점수(브라이어): <b className="tabular-nums">{formatBrier(myBrier)}</b>
              <span className="text-xs text-zinc-500"> · 낮을수록 정확, 50% 찍기 = 0.250</span>
            </p>
          )}
        </section>
      )}
      {q.status === "annulled" && (
        <p className="rounded-lg bg-zinc-100 p-4 text-sm dark:bg-zinc-900">이 질문은 무효 처리되어 점수에 반영되지 않습니다.</p>
      )}

      <section className="grid gap-6 md:grid-cols-[1fr_20rem]">
        <div className="flex flex-col gap-4">
          <div className="flex gap-8">
            <ProbabilityBadge value={aggregate?.mean} size="lg" label="평균 확률" />
            <ProbabilityBadge value={aggregate?.elite} size="lg" label="정예 예측" />
            <div className="flex flex-col justify-end text-xs text-zinc-500">예측자 {aggregate?.forecasterCount ?? 0}명</div>
          </div>
          <ProbabilityChart points={points} outcome={resolved ? q.outcome : null} />
          <p className="text-xs text-zinc-500">
            정예 예측은 판정 질문 5개 이상인 예측자를 과거 정확도로 가중한 값입니다.
          </p>
          <EmbedCode slug={q.slug} origin={origin} />
        </div>
        <div>
          <ForecastForm slug={q.slug} action={submitForecastAction} loggedIn={loggedIn} closed={closed} initial={myCurrent} />
        </div>
      </section>

      <section className="rounded-lg border border-zinc-200 p-4 text-sm dark:border-zinc-800">
        <dl className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2"><dt className="font-medium">판정 기준</dt><dd className="mt-0.5 whitespace-pre-line text-zinc-700 dark:text-zinc-300">{q.resolutionCriteria}</dd></div>
          <div className="sm:col-span-2"><dt className="font-medium">판정 출처</dt><dd className="mt-0.5 text-zinc-700 dark:text-zinc-300">{q.resolutionSource}</dd></div>
          {meta.map(([k, v]) => (
            <div key={k}><dt className="font-medium">{k}</dt><dd className="mt-0.5 text-zinc-700 dark:text-zinc-300">{v}</dd></div>
          ))}
        </dl>
      </section>

      {loggedIn && history.length > 0 && (
        <section>
          <h2 className="mb-2 font-medium">내 예측 이력</h2>
          <ul className="divide-y divide-zinc-200 text-sm dark:divide-zinc-800">
            {[...history].reverse().map((f) => (
              <li key={f.id} className="flex items-baseline gap-3 py-2">
                <span className="w-12 font-semibold tabular-nums">{f.probability}%</span>
                <span className="flex-1 text-zinc-600 dark:text-zinc-400">{f.rationale}</span>
                <time className="text-xs text-zinc-500">{formatDateTimeKst(f.createdAt)}</time>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2 className="mb-2 font-medium">최근 근거</h2>
        {rationales.length === 0 ? (
          <p className="text-sm text-zinc-500">아직 등록된 근거가 없습니다.</p>
        ) : (
          <ul className="divide-y divide-zinc-200 text-sm dark:divide-zinc-800">
            {rationales.map((r, i) => (
              <li key={i} className="flex flex-col gap-0.5 py-2">
                <div className="flex items-baseline gap-2">
                  <b>{r.displayName}</b>
                  <span className="tabular-nums text-zinc-600 dark:text-zinc-400">{r.probability}%</span>
                  <time className="ml-auto text-xs text-zinc-500">{formatDateTimeKst(r.createdAt)}</time>
                </div>
                <p>{r.rationale}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      {hostName && (
        <p className="text-xs text-zinc-500">이 질문은 이용자가 출제했으며 운영팀 심사를 거쳐 공개되었습니다. 판정은 운영팀이 합니다.</p>
      )}

      <section className="text-sm">
        <details className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
          <summary className="cursor-pointer text-zinc-600 dark:text-zinc-400">이 질문 신고하기</summary>
          <div className="mt-3">
            {loggedIn ? <ReportForm slug={q.slug} action={reportQuestionAction} /> : (
              <p className="text-zinc-500">신고하려면 <a href={`/login?next=${encodeURIComponent(`/questions/${q.slug}`)}`} className="underline">로그인</a>이 필요합니다.</p>
            )}
          </div>
        </details>
      </section>

      {resolved && loggedIn && dispute && (
        <section className="rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
          <h2 className="mb-2 font-medium">판정 이의제기</h2>
          {dispute.allowed ? (
            <>
              {dispute.deadline && <p className="mb-2 text-xs text-zinc-500">접수 기한 {formatDateTimeKst(dispute.deadline)}</p>}
              <DisputeForm slug={q.slug} action={submitDisputeAction} />
            </>
          ) : (
            <p className="text-sm text-zinc-500">{dispute.reason ?? "이의제기를 할 수 없습니다."}</p>
          )}
        </section>
      )}
    </article>
  );
}
