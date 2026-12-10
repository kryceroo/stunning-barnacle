import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { getHostStatus, listMySubmissions, type HostedSubmissionRow } from "@/lib/hosting";
import { formatKst } from "@/lib/admin/datetime";
import { ActionForm, btnGhost } from "../admin/_components/ActionForm";
import { HostForm } from "./HostForm";
import { withdrawAction } from "./actions";

export const metadata: Metadata = { title: "질문 출제" };
export const dynamic = "force-dynamic";

const STATUS: Record<HostedSubmissionRow["status"], { label: string; cls: string }> = {
  submitted: { label: "심사 중", cls: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200" },
  approved: { label: "승인·공개", cls: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200" },
  rejected: { label: "반려", cls: "bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200" },
  withdrawn: { label: "철회", cls: "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300" },
};

export default async function HostPage() {
  const user = await requireUser();
  const [status, subs] = await Promise.all([getHostStatus(user.id), listMySubmissions(user.id)]);
  const { eligibility: el, quota } = status;

  let blocked: string | null = null;
  if (status.rights === "suspended") blocked = `출제권이 정지되었습니다${status.suspendedReason ? `: ${status.suspendedReason}` : ""}`;
  else if (!el.ok) blocked = "아래 자격 조건을 모두 충족하면 출제할 수 있습니다.";
  else if (!status.canSubmit) blocked = quota.usedThisWeek >= quota.weeklyLimit
    ? "이번 주 제출 한도를 모두 사용했습니다." : quota.pending >= quota.pendingLimit ? "심사 대기 건수 한도에 도달했습니다." : "지금은 제출할 수 없습니다.";

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-2xl font-semibold">질문 출제</h1>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          예측 실적이 충분한 이용자는 직접 질문을 제출할 수 있습니다. 출제권은 정확도와 참여로만 얻으며, 돈으로 얻거나 유료 여부와는 무관합니다.
        </p>
      </header>

      <section className="rounded-lg border border-zinc-300 bg-zinc-50 p-4 text-sm dark:border-zinc-700 dark:bg-zinc-900" aria-label="출제 안내">
        <ul className="list-disc space-y-1 pl-5">
          <li>경품·보상을 걸 수 없습니다. 질문이나 설명에 경품·보상 문구를 쓰면 반려됩니다.</li>
          <li>판정은 항상 운영팀이 합니다. 출제자는 판정하지 않으며 자기 질문에 예측할 수 없습니다.</li>
          <li>제출한 질문은 운영팀 심사를 거쳐 승인된 뒤에 공개됩니다.</li>
          <li>국내 선거, 특정 개인에 대한 비방·의혹 제기, 불법·유해 내용은 출제할 수 없습니다.</li>
        </ul>
      </section>

      <section aria-label="출제 자격">
        <h2 className="mb-2 font-medium">출제 자격 {el.ok ? <span className="text-sm font-normal text-emerald-700 dark:text-emerald-400">· 충족</span> : <span className="text-sm font-normal text-zinc-500">· 미충족</span>}</h2>
        <ul className="divide-y divide-zinc-200 rounded-lg border border-zinc-200 text-sm dark:divide-zinc-800 dark:border-zinc-800" data-testid="host-checks">
          {el.checks.map((c) => (
            <li key={c.key} className="flex flex-wrap items-center gap-x-3 gap-y-1 p-3">
              <span aria-label={c.ok ? "충족" : "미충족"} className={`w-5 text-center font-bold ${c.ok ? "text-emerald-600" : "text-red-600"}`}>{c.ok ? "✓" : "✗"}</span>
              <span className="font-medium">{c.label}</span>
              <span className="text-zinc-600 dark:text-zinc-400">현재 {c.current}</span>
              <span className="text-xs text-zinc-500 sm:ml-auto">필요 {c.need}</span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-zinc-500">
          이번 주 제출 {quota.usedThisWeek}/{quota.weeklyLimit}건 · 심사 대기 {quota.pending}/{quota.pendingLimit}건
        </p>
      </section>

      <section aria-label="질문 제출">
        <h2 className="mb-2 font-medium">질문 제출</h2>
        {blocked && <p className="mb-3 rounded-md bg-zinc-100 p-3 text-sm dark:bg-zinc-900" role="status" data-testid="host-blocked">{blocked}</p>}
        <HostForm disabled={!status.canSubmit} />
      </section>

      <section aria-label="내 제출">
        <h2 className="mb-2 font-medium">내 제출</h2>
        {subs.length === 0 ? (
          <p className="text-sm text-zinc-500">아직 제출한 질문이 없습니다.</p>
        ) : (
          <ul className="divide-y divide-zinc-200 rounded-lg border border-zinc-200 text-sm dark:divide-zinc-800 dark:border-zinc-800">
            {subs.map((s) => (
              <li key={s.submissionId} className="flex flex-col gap-1 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-full px-2 py-0.5 text-xs ${STATUS[s.status].cls}`}>{STATUS[s.status].label}</span>
                  {s.status === "approved" ? <Link href={`/questions/${s.slug}`} className="font-medium underline">{s.title}</Link> : <span className="font-medium">{s.title}</span>}
                  <time className="ml-auto text-xs text-zinc-500">{formatKst(s.createdAt)}</time>
                </div>
                {s.reviewNote && <p className="text-zinc-600 dark:text-zinc-400">심사 의견: {s.reviewNote}</p>}
                {s.status === "approved" && <p className="text-xs text-zinc-500">참여자 {s.participants}명</p>}
                {s.status === "submitted" && (
                  <ActionForm action={withdrawAction} submitLabel="철회" confirm="제출을 철회할까요?" buttonClassName={btnGhost} className="flex flex-col gap-1">
                    <input type="hidden" name="submissionId" value={s.submissionId} />
                  </ActionForm>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
