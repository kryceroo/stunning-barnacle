import { desc } from "drizzle-orm";
import { db } from "@/db";
import { seasons } from "@/db/schema";
import { getLeaderboard, type LeaderboardQuery } from "@/lib/scoring";
import { Tabs } from "@/components/ui/Tabs";
import { currentMonthKst, formatBrier } from "@/components/ui/format";

export const dynamic = "force-dynamic";
export const metadata = { title: "순위" };

type SP = { period?: string; season?: string };

export default async function LeaderboardPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const seasonList = await db.select().from(seasons).orderBy(desc(seasons.startsAt));
  const period = sp.period === "month" || sp.period === "season" ? sp.period : "all";
  const season = seasonList.find((s) => s.id === sp.season) ?? seasonList[0];

  let query: LeaderboardQuery | null;
  if (period === "month") query = { period: "month", month: currentMonthKst(), limit: 100 };
  else if (period === "season") query = season ? { period: "season", seasonId: season.id, limit: 100 } : null;
  else query = { period: "all", limit: 100 };

  const rows = query ? await getLeaderboard(query) : [];
  const minQuestions = period === "month" ? 3 : 5;

  return (
    <div className="flex flex-col gap-5">
      <header>
        <h1 className="text-2xl font-semibold">순위</h1>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          평균 브라이어 점수: 낮을수록 정확합니다. 모든 질문에 50%를 찍으면 0.250입니다.
        </p>
      </header>

      <Tabs items={[
        { label: "전체", href: "/leaderboard", active: period === "all" },
        { label: "이번 달", href: "/leaderboard?period=month", active: period === "month" },
        { label: "시즌", href: "/leaderboard?period=season", active: period === "season" },
      ]} />
      {period === "season" && seasonList.length > 0 && (
        <Tabs size="sm" items={seasonList.map((s) => ({
          label: s.name, href: `/leaderboard?period=season&season=${s.id}`, active: s.id === season?.id,
        }))} />
      )}

      {rows.length === 0 ? (
        <p className="rounded-lg border border-dashed border-zinc-300 py-16 text-center text-sm text-zinc-500 dark:border-zinc-700">
          {period === "season" && !season
            ? "등록된 시즌이 없습니다."
            : `표시할 순위가 없습니다. 판정된 질문이 ${minQuestions}개 이상인 예측자부터 순위에 올라갑니다.`}
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[20rem] text-sm">
            <thead className="border-b border-zinc-200 text-left text-xs text-zinc-500 dark:border-zinc-800">
              <tr>
                <th scope="col" className="w-14 py-2">순위</th><th scope="col">닉네임</th>
                <th scope="col" className="text-right">평균 브라이어</th><th scope="col" className="text-right">판정 질문 수</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-900">
              {rows.map((r) => (
                <tr key={r.userId}>
                  <td className="py-2 tabular-nums">{r.rank}</td>
                  <td className="font-medium">{r.displayName}</td>
                  <td className="text-right tabular-nums">{formatBrier(r.meanBrier)}</td>
                  <td className="text-right tabular-nums">{r.questionsScored}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
