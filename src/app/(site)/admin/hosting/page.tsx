import Link from "next/link";
import { requireAdmin } from "@/lib/auth/session";
import {
  listHiddenQuestions, listHostRights, listReports, listSubmissionQueue,
  type ReportStatusFilter, type SubmissionStatus,
} from "@/lib/admin/hosting";
import { formatKst, toKstLocalInput } from "@/lib/admin/datetime";
import { ActionForm, btnDanger, btnGhost } from "../_components/ActionForm";
import { cardCls, inputCls, tdCls, thCls } from "../_components/ui";
import {
  approveAction, grantAction, reinstateAction, rejectAction, reportAction, restoreAction, suspendAction,
} from "./actions";

const TABS = [["queue", "심사 대기"], ["rights", "출제권"], ["reports", "신고"]] as const;
const SUB_LABEL: Record<SubmissionStatus, string> = { submitted: "심사 대기", approved: "승인", rejected: "반려", withdrawn: "철회" };
const REP_LABEL: Record<ReportStatusFilter, string> = { open: "처리 대기", actioned: "조치 완료", dismissed: "기각" };

export default async function AdminHostingPage({ searchParams }: { searchParams: Promise<{ tab?: string; status?: string }> }) {
  await requireAdmin();
  const { tab: t, status } = await searchParams;
  const tab = TABS.some(([k]) => k === t) ? (t as (typeof TABS)[number][0]) : "queue";
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">이용자 출제 관리</h1>
      <div className="flex gap-4 border-b border-zinc-200 text-sm dark:border-zinc-800">
        {TABS.map(([k, label]) => (
          <Link key={k} href={`/admin/hosting?tab=${k}`} className={`pb-2 ${tab === k ? "border-b-2 border-zinc-900 font-semibold dark:border-zinc-100" : ""}`}>{label}</Link>
        ))}
      </div>
      {tab === "queue" && <Queue status={status} />}
      {tab === "rights" && <Rights />}
      {tab === "reports" && <Reports status={status} />}
    </div>
  );
}

async function Queue({ status }: { status?: string }) {
  const filter: SubmissionStatus = status === "approved" || status === "rejected" || status === "withdrawn" ? status : "submitted";
  const rows = await listSubmissionQueue(filter);
  return (
    <section className="flex flex-col gap-3">
      <div className="flex gap-3 text-sm">
        {(Object.keys(SUB_LABEL) as SubmissionStatus[]).map((s) => (
          <Link key={s} className={filter === s ? "font-semibold underline" : "underline"} href={`/admin/hosting?tab=queue&status=${s}`}>{SUB_LABEL[s]}</Link>
        ))}
      </div>
      {rows.length === 0 && <p className="text-sm text-zinc-500">제출이 없습니다.</p>}
      {rows.map((r) => (
        <article key={r.id} className={`${cardCls} flex flex-col gap-2 text-sm`}>
          <div className="flex flex-wrap justify-between gap-2">
            <Link className="font-medium underline" href={`/admin/questions/${r.question.id}`}>{r.question.title}</Link>
            <span className="text-zinc-500">{SUB_LABEL[r.status]} · 제출 {formatKst(r.createdAt)}</span>
          </div>
          <p className="text-zinc-600 dark:text-zinc-400">
            출제자 {r.hostName} · 확정 {r.hostResolved}건 · 평균 Brier {r.hostMeanBrier === null ? "-" : r.hostMeanBrier.toFixed(3)}
            {r.hostBanned && " · 차단됨"}{r.hostRestricted && " · 보호자 동의 필요"}
          </p>
          <dl className="grid gap-1 sm:grid-cols-[8rem_1fr]">
            <dt className="text-zinc-500">분류</dt><dd>{r.question.category}</dd>
            <dt className="text-zinc-500">설명</dt><dd className="whitespace-pre-wrap">{r.question.description || "-"}</dd>
            <dt className="text-zinc-500">판정 기준</dt><dd className="whitespace-pre-wrap">{r.question.resolutionCriteria}</dd>
            <dt className="text-zinc-500">판정 출처</dt><dd className="whitespace-pre-wrap">{r.question.resolutionSource}</dd>
            <dt className="text-zinc-500">일정</dt>
            <dd>공개 {formatKst(r.question.openAt)} / 마감 {formatKst(r.question.closeAt)} / 판정 예정 {formatKst(r.question.resolveBy)}</dd>
          </dl>
          {r.status === "submitted" ? (
            <>
              {r.complianceIssues.length > 0 ? (
                <ul className="list-disc rounded bg-red-50 p-2 pl-6 text-red-700 dark:bg-red-950 dark:text-red-300">
                  {r.complianceIssues.map((i, k) => <li key={k}>준법 재검사: {i.message} (“{i.match}”)</li>)}
                </ul>
              ) : <p className="text-green-700 dark:text-green-400">준법 재검사 통과</p>}
              <div className="grid gap-3 md:grid-cols-2">
                <ActionForm action={approveAction} submitLabel="승인·공개" confirm="승인하면 질문이 즉시 공개됩니다. 진행할까요?">
                  <input type="hidden" name="id" value={r.id} />
                  <label className="text-xs text-zinc-500">공개 시각 변경 (KST, 비우면 기존 값·과거면 지금)
                    <input type="datetime-local" name="openAt" className={inputCls} defaultValue={toKstLocalInput(r.question.openAt)} />
                  </label>
                </ActionForm>
                <ActionForm action={rejectAction} submitLabel="반려" buttonClassName={btnDanger}>
                  <input type="hidden" name="id" value={r.id} />
                  <textarea className={inputCls} name="note" rows={2} minLength={5} required placeholder="반려 사유 (5자 이상, 출제자에게 표시)" />
                </ActionForm>
              </div>
            </>
          ) : r.reviewNote && <p className="text-zinc-600 dark:text-zinc-400">심사 메모: {r.reviewNote} ({formatKst(r.reviewedAt)})</p>}
        </article>
      ))}
    </section>
  );
}

async function Rights() {
  const rows = await listHostRights();
  return (
    <section className="flex flex-col gap-3">
      <ActionForm action={grantAction} submitLabel="출제권 부여" className="flex max-w-md flex-col gap-2">
        <label className="text-sm">이메일 또는 닉네임(정확히 일치)
          <input name="who" className={inputCls} required />
        </label>
        <p className="text-xs text-zinc-500">자격 수치는 면제되지만 차단·보호자 동의 필요·만 19세 미만 계정은 부여할 수 없습니다.</p>
      </ActionForm>
      {rows.length === 0 && <p className="text-sm text-zinc-500">출제권 보유자가 없습니다.</p>}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead><tr className="border-b border-zinc-200 dark:border-zinc-800">
            <th className={thCls}>사용자</th><th className={thCls}>상태</th><th className={thCls}>부여</th>
            <th className={thCls}>실적</th><th className={thCls}>처리</th>
          </tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.userId} className="border-b border-zinc-100 dark:border-zinc-900">
                <td className={tdCls}>{r.displayName}<div className="text-xs text-zinc-500">{r.email}{r.banned && " · 차단됨"}</div></td>
                <td className={tdCls}>{r.status === "active" ? "활성" : "정지"}{r.suspendedReason && <div className="text-xs text-zinc-500">{r.suspendedReason} ({formatKst(r.suspendedAt)})</div>}</td>
                <td className={tdCls}>{r.source === "admin" ? "운영자" : "자동"} · {formatKst(r.grantedAt)}</td>
                <td className={tdCls}>확정 {r.resolved}건 · Brier {r.meanBrier === null ? "-" : r.meanBrier.toFixed(3)}</td>
                <td className={tdCls}>
                  {r.status === "active" ? (
                    <ActionForm action={suspendAction} submitLabel="정지" buttonClassName={btnDanger}>
                      <input type="hidden" name="userId" value={r.userId} />
                      <input className={inputCls} name="reason" minLength={5} required placeholder="정지 사유 (5자 이상)" />
                    </ActionForm>
                  ) : (
                    <ActionForm action={reinstateAction} submitLabel="정지 해제" buttonClassName={btnGhost}>
                      <input type="hidden" name="userId" value={r.userId} />
                    </ActionForm>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

async function Reports({ status }: { status?: string }) {
  const filter: ReportStatusFilter = status === "actioned" || status === "dismissed" ? status : "open";
  const [groups, hidden] = await Promise.all([listReports(filter), listHiddenQuestions()]);
  return (
    <section className="flex flex-col gap-4">
      <div className="flex gap-3 text-sm">
        {(Object.keys(REP_LABEL) as ReportStatusFilter[]).map((s) => (
          <Link key={s} className={filter === s ? "font-semibold underline" : "underline"} href={`/admin/hosting?tab=reports&status=${s}`}>{REP_LABEL[s]}</Link>
        ))}
      </div>
      {groups.length === 0 && <p className="text-sm text-zinc-500">신고가 없습니다.</p>}
      {groups.map((g) => (
        <article key={g.questionId} className={`${cardCls} flex flex-col gap-2 text-sm`}>
          <div className="flex flex-wrap justify-between gap-2">
            <Link className="font-medium underline" href={`/admin/questions/${g.questionId}`}>{g.title}</Link>
            <span className="text-zinc-500">신고 {g.total}건 (신고자 {g.reporters}명){g.hostName ? ` · 출제 ${g.hostName}` : ""}</span>
          </div>
          <p>{g.reasons.map((r) => `${r.label} ${r.count}`).join(" · ")}</p>
          {g.hiddenAt && <p className="text-amber-700 dark:text-amber-400">임시 비공개 중 ({formatKst(g.hiddenAt)}{g.hiddenReason ? ` · ${g.hiddenReason}` : ""})</p>}
          {g.details.length > 0 && (
            <ul className="list-disc pl-5 text-zinc-600 dark:text-zinc-400">
              {g.details.map((d, k) => <li key={k}>[{d.reason}] {d.detail}</li>)}
            </ul>
          )}
          {filter === "open" && (
            <div className="flex flex-wrap gap-3">
              <ActionForm action={reportAction} submitLabel="신고 기각" buttonClassName={btnGhost}>
                <input type="hidden" name="questionId" value={g.questionId} /><input type="hidden" name="action" value="dismiss" />
              </ActionForm>
              <ActionForm action={reportAction} submitLabel="임시 비공개" buttonClassName={btnGhost}>
                <input type="hidden" name="questionId" value={g.questionId} /><input type="hidden" name="action" value="hide" />
                <input className={inputCls} name="note" minLength={5} required placeholder="조치 사유 (5자 이상)" />
              </ActionForm>
              <ActionForm action={reportAction} submitLabel="무효 처리" buttonClassName={btnDanger} confirm="질문을 무효 처리합니다(점수 삭제). 진행할까요?">
                <input type="hidden" name="questionId" value={g.questionId} /><input type="hidden" name="action" value="annul" />
                <input className={inputCls} name="note" minLength={5} required placeholder="무효 사유 (5자 이상)" />
              </ActionForm>
            </div>
          )}
        </article>
      ))}
      <h2 className="text-lg font-semibold">임시 비공개 질문</h2>
      {hidden.length === 0 && <p className="text-sm text-zinc-500">비공개 중인 질문이 없습니다.</p>}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <tbody>
            {hidden.map((h) => (
              <tr key={h.id} className="border-b border-zinc-100 dark:border-zinc-900">
                <td className={tdCls}><Link className="underline" href={`/admin/questions/${h.id}`}>{h.title}</Link>
                  <div className="text-xs text-zinc-500">{formatKst(h.hiddenAt)} · {h.hiddenReason ?? "신고 누적 자동 비공개"} · 열린 신고 {h.openReports}건</div></td>
                <td className={tdCls}>
                  <ActionForm action={restoreAction} submitLabel="복구" buttonClassName={btnGhost} confirm="공개 상태로 복구하고 열린 신고를 기각 처리합니다. 진행할까요?">
                    <input type="hidden" name="questionId" value={h.id} />
                  </ActionForm>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
