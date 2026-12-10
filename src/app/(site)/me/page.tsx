import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { getUserCalibration, getUserScoreHistory, getUserStats } from "@/lib/scoring";
import { ScoreHistoryChart } from "@/components/forecast/ScoreHistoryChart";
import { CalibrationChart } from "@/components/forecast/CalibrationChart";
import { getUserPortfolio } from "@/lib/forecasts/service";
import { formatBrier, formatDateKst } from "@/components/ui/format";
import { getProgress, getPublicProfile } from "@/lib/gamification";
import { xpForLevel } from "@/lib/gamification/rules";
import { BadgeGrid, EXPERT_NOTE, ProgressBar, TierBadge } from "@/components/gamification/parts";

export const dynamic = "force-dynamic";
export const metadata = { title: "내 예측" };

const STATUS_LABEL: Record<string, string> = {
  open: "진행 중", closed: "마감", resolved: "판정 완료", annulled: "무효",
};

export default async function MePage() {
  const user = await requireUser();
  // 섹션별 격리: 한 쿼리가 실패해도 나머지 화면은 그대로 보여준다.
  const safe = async <T,>(fn: () => Promise<T>): Promise<T | null> => {
    try { return await fn(); } catch (e) { console.error("[me] 섹션 조회 실패", e); return null; }
  };
  const [stats, portfolioRaw, history, calibration, progress, profile] = await Promise.all([
    safe(() => getUserStats(user.id)), safe(() => getUserPortfolio(user.id)),
    safe(() => getUserScoreHistory(user.id)), safe(() => getUserCalibration(user.id)),
    safe(() => getProgress(user.id)), safe(() => getPublicProfile(user.displayName)),
  ]);
  const portfolio = portfolioRaw ?? [];
  const sectionError = (name: string) => (
    <p role="alert" className="rounded-lg bg-zinc-100 p-3 text-sm text-zinc-600 dark:bg-zinc-900 dark:text-zinc-400">{name}을(를) 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.</p>
  );

  const cards: [string, string][] = [
    ["예측한 질문", stats ? String(stats.questionsForecasted) : "–"],
    ["판정된 질문", stats ? String(stats.questionsScored) : "–"],
    ["평균 브라이어", formatBrier(stats?.meanBrier)],
    ["전체 순위", stats?.rankAll != null ? `${stats.rankAll}위` : "–"],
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

      <section aria-labelledby="growth-h" data-testid="gamification" className="flex flex-col gap-3">
        <h2 id="growth-h" className="font-medium">성장</h2>
        {!progress ? sectionError("성장 정보") : (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xl font-semibold" data-testid="level">Lv.{progress.level}</span>
              <TierBadge tier={progress.leagueTier} name={progress.leagueName} />
              <span className="text-sm text-zinc-600 dark:text-zinc-400" data-testid="streak">
                연속 {progress.streakWeeks}주 (최고 {progress.bestStreakWeeks}주) · 스트릭 보호 {progress.streakFreezes}개
              </span>
            </div>
            <div>
              <ProgressBar label="다음 레벨까지 경험치" value={progress.totalXp - xpForLevel(progress.level)} max={xpForLevel(progress.level + 1) - xpForLevel(progress.level)} />
              <p className="mt-1 text-xs text-zinc-500">총 {progress.totalXp} XP · 다음 레벨까지 {progress.xpToNext} XP · <Link href="/league" className="underline">주간 리그 보기</Link></p>
            </div>
          </>
        )}
        <div>
          <h3 className="mb-2 text-sm font-medium">배지</h3>
          {profile ? <BadgeGrid earned={profile.badges} /> : sectionError("배지")}
          <p className="mt-2 text-xs text-zinc-500">{EXPERT_NOTE}</p>
        </div>
      </section>

      <section aria-labelledby="accuracy-h" data-testid="personal-accuracy" className="flex flex-col gap-5">
        <h2 id="accuracy-h" className="font-medium">개인 정확도</h2>
        <div>
          <h3 className="mb-2 text-sm font-medium">점수 이력 (누적 평균 브라이어)</h3>
          {history ? <ScoreHistoryChart values={history.map((h) => h.cumulativeMeanBrier)} /> : sectionError("점수 이력")}
        </div>
        <div>
          <h3 className="mb-1 text-sm font-medium">보정 (내 확률 vs 실제 결과)</h3>
          <p className="mb-2 text-xs text-zinc-500">예를 들어 내가 70%라고 예측한 질문들 중 실제로 YES 로 판정된 비율입니다. 대각선에 가까울수록 잘 보정된 예측입니다.</p>
          {calibration ? <CalibrationChart bins={calibration} /> : sectionError("보정 표")}
        </div>
      </section>

      <section>
        <h2 className="mb-2 font-medium">내 예측 포트폴리오</h2>
        {portfolioRaw === null ? sectionError("포트폴리오") : portfolio.length === 0 ? (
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
