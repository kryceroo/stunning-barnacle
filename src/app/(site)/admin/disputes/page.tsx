import Link from "next/link";
import { requireAdmin } from "@/lib/auth/session";
import { listDisputes } from "@/lib/admin/disputes";
import { formatKst } from "@/lib/admin/datetime";
import { ActionForm, btnGhost } from "../_components/ActionForm";
import { cardCls, inputCls } from "../_components/ui";
import { handleDisputeAction } from "./actions";

const LABEL = { open: "처리 대기", accepted: "수용", rejected: "기각" } as const;

export default async function AdminDisputesPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  await requireAdmin();
  const { status } = await searchParams;
  const filter = status === "open" || status === "accepted" || status === "rejected" ? status : undefined;
  const rows = await listDisputes(filter);
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">이의제기</h1>
      <div className="flex gap-3 text-sm">
        <Link className="underline" href="/admin/disputes">전체</Link>
        {(Object.keys(LABEL) as (keyof typeof LABEL)[]).map((s) => <Link key={s} className="underline" href={`/admin/disputes?status=${s}`}>{LABEL[s]}</Link>)}
      </div>
      {rows.length === 0 && <p className="text-sm text-zinc-500">이의제기가 없습니다.</p>}
      {rows.map((d) => (
        <article key={d.id} className={`${cardCls} flex flex-col gap-2 text-sm`}>
          <div className="flex flex-wrap justify-between gap-2">
            <Link className="font-medium underline" href={`/admin/questions/${d.questionId}`}>{d.questionTitle}</Link>
            <span className="text-zinc-500">{LABEL[d.status]} · 현재 판정 {d.questionOutcome === null ? "-" : d.questionOutcome ? "YES" : "NO"}</span>
          </div>
          <p className="text-zinc-500">{d.displayName} · {formatKst(d.createdAt)}</p>
          <p className="whitespace-pre-wrap">{d.body}</p>
          {d.status === "open" ? (
            <div className="flex flex-col gap-2">
              <ActionForm action={handleDisputeAction} submitLabel="수용" confirm="수용 처리할까요? (결과 변경은 질문 상세에서 별도로 정정)">
                <input type="hidden" name="id" value={d.id} /><input type="hidden" name="decision" value="accept" />
                <textarea className={inputCls} name="adminNote" rows={2} placeholder="처리 메모 (수용 사유)" required />
              </ActionForm>
              <ActionForm action={handleDisputeAction} submitLabel="기각" buttonClassName={btnGhost}>
                <input type="hidden" name="id" value={d.id} /><input type="hidden" name="decision" value="reject" />
                <textarea className={inputCls} name="adminNote" rows={2} placeholder="처리 메모 (기각 사유)" required />
              </ActionForm>
            </div>
          ) : (
            <p className="text-zinc-600 dark:text-zinc-400">처리 메모: {d.adminNote} ({formatKst(d.handledAt)})</p>
          )}
        </article>
      ))}
    </div>
  );
}
