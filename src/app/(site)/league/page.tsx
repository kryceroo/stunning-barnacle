import Link from "next/link";
import { getCurrentUser } from "@/lib/auth/session";
import { getLeagueView, type LeagueView } from "@/lib/gamification";
import { LEAGUE } from "@/lib/gamification/rules";
import { TierBadge } from "@/components/gamification/parts";
import { formatDateKst } from "@/components/ui/format";

export const dynamic = "force-dynamic";
export const metadata = { title: "주간 리그" };

const ZONE: Record<string, { label: string; row: string; text: string }> = {
  promote: { label: "승급권", row: "bg-emerald-50 dark:bg-emerald-950/30", text: "text-emerald-700 dark:text-emerald-400" },
  safe: { label: "안전", row: "", text: "text-zinc-500" },
  demote: { label: "강등권", row: "bg-rose-50 dark:bg-rose-950/30", text: "text-rose-700 dark:text-rose-400" },
};

function remaining(endsAt: Date): string {
  const ms = endsAt.getTime() - Date.now();
  if (ms <= 0) return "곧 마감 처리됩니다";
  const d = Math.floor(ms / 86400e3), h = Math.floor((ms % 86400e3) / 3600e3);
  return d > 0 ? `${d}일 ${h}시간 남음` : `${h}시간 ${Math.floor((ms % 3600e3) / 60e3)}분 남음`;
}

function Rules() {
  return (
    <section className="rounded-lg bg-zinc-100 p-4 text-sm text-zinc-700 dark:bg-zinc-900 dark:text-zinc-300">
      <h2 className="mb-1 font-medium">리그 규칙</h2>
      <ul className="list-disc space-y-0.5 pl-5">
        <li>매주 월요일 00:00(KST)에 시작하며, 같은 등급의 최대 {LEAGUE.cohortSize}명이 한 그룹으로 묶입니다.</li>
        <li>등급: {LEAGUE.tiers.join(" → ")}</li>
        <li>주간 XP 상위 {LEAGUE.promoteTop}명은 승급합니다. 단, 주간 XP {LEAGUE.minWeeklyXpToPromote} 이상이어야 합니다.</li>
        <li>하위 {LEAGUE.demoteBottom}명은 강등됩니다(브론즈는 강등 없음).</li>
        <li>그룹 인원이 {LEAGUE.minCohortForMovement}명 미만이면 등급 이동이 없습니다.</li>
        <li>등급은 활동으로만 오르며 결제로 얻을 수 없습니다. 유료 기능은 리그·XP·순위와 무관합니다.</li>
      </ul>
    </section>
  );
}

export default async function LeaguePage() {
  const user = await getCurrentUser();
  let view: LeagueView | null = null;
  let failed = false;
  if (user) {
    try { view = await getLeagueView(user.id); } catch (e) { console.error("[league] 조회 실패", e); failed = true; }
  }

  return (
    <div className="flex flex-col gap-5">
      <header>
        <h1 className="text-2xl font-semibold">주간 리그</h1>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">예측 활동으로 얻은 주간 XP 로 같은 등급 사용자와 순위를 겨룹니다.</p>
      </header>

      {!user ? (
        <p data-testid="league-guest" className="rounded-lg border border-dashed border-zinc-300 py-12 text-center text-sm text-zinc-500 dark:border-zinc-700">
          리그에 참여하려면 <Link href="/login?next=/league" className="underline">로그인</Link> 또는 <Link href="/signup" className="underline">가입</Link>해 주세요.
        </p>
      ) : failed || !view ? (
        <p role="alert" className="rounded-lg bg-zinc-100 p-3 text-sm text-zinc-600 dark:bg-zinc-900 dark:text-zinc-400">리그 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <TierBadge tier={view.tier} name={view.tierName} />
            <span className="text-sm text-zinc-600 dark:text-zinc-400" data-testid="league-countdown">
              이번 주 마감 {formatDateKst(view.endsAt)} · {remaining(view.endsAt)}
            </span>
          </div>

          {view.rows.length === 0 ? (
            <p data-testid="league-empty" className="rounded-lg border border-dashed border-zinc-300 py-12 text-center text-sm text-zinc-500 dark:border-zinc-700">
              아직 배정된 그룹이 없습니다. 예측을 남기면 이번 주 순위에 나타납니다. <Link href="/" className="underline">질문 둘러보기</Link>
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table data-testid="league-table" className="w-full min-w-[22rem] text-sm">
                <caption className="sr-only">이번 주 리그 순위</caption>
                <thead className="border-b border-zinc-200 text-left text-xs text-zinc-500 dark:border-zinc-800">
                  <tr>
                    <th scope="col" className="w-14 py-2">순위</th><th scope="col">닉네임</th>
                    <th scope="col" className="text-right">주간 XP</th><th scope="col" className="pl-4 text-right">구간</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-900">
                  {view.rows.map((r) => {
                    const z = ZONE[r.zone] ?? ZONE.safe;
                    return (
                      <tr key={r.userId} data-me={r.isMe} aria-current={r.isMe ? "true" : undefined}
                        className={`${z.row} ${r.isMe ? "font-semibold outline outline-2 -outline-offset-2 outline-blue-600" : ""}`}>
                        <td className="py-2 pl-1 tabular-nums">{r.rank}</td>
                        <td><Link href={`/u/${encodeURIComponent(r.displayName)}`} className="hover:underline">{r.displayName}</Link>{r.isMe && <span className="ml-1 text-xs text-blue-600">(나)</span>}</td>
                        <td className="text-right tabular-nums">{r.weeklyXp}</td>
                        <td className={`pl-4 pr-1 text-right text-xs ${z.text}`}>{z.label}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
      <Rules />
    </div>
  );
}
