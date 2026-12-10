import Link from "next/link";
import { requireAdmin } from "@/lib/auth/session";
import { listOutbox, type OutboxStatus } from "@/lib/admin/hosting";
import { formatKst } from "@/lib/admin/datetime";
import { ActionForm } from "../_components/ActionForm";
import { cardCls } from "../_components/ui";
import { markSentAction } from "./actions";

const LABEL: Record<OutboxStatus, string> = { queued: "발송 대기", sent: "발송 완료", failed: "실패" };

export default async function AdminOutboxPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  await requireAdmin();
  const { status } = await searchParams;
  const filter: OutboxStatus = status === "sent" || status === "failed" ? status : "queued";
  const rows = await listOutbox(filter);
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">발송 대기 메일</h1>
      <p className="rounded-md border border-amber-400 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200" role="note">
        주의: 본문의 동의 링크로는 보호자를 대신해 동의·거부를 할 수 있습니다. 링크는 <strong>아래 표시된 수신자(보호자) 이메일로만</strong> 전달하고, 다른 곳에 공유하거나 직접 열어 보지 마세요.
        전달을 마친 뒤 &quot;발송 처리됨&quot;을 눌러 주세요.
      </p>
      <div className="flex gap-3 text-sm">
        {(Object.keys(LABEL) as OutboxStatus[]).map((s) => (
          <Link key={s} className={filter === s ? "font-semibold underline" : "underline"} href={`/admin/outbox?status=${s}`}>{LABEL[s]}</Link>
        ))}
      </div>
      {rows.length === 0 && <p className="text-sm text-zinc-500">메일이 없습니다.</p>}
      {rows.map((m) => (
        <article key={m.id} className={`${cardCls} flex flex-col gap-2 text-sm`}>
          <div className="flex flex-wrap justify-between gap-2">
            <span className="font-medium">받는 사람: {m.toEmail}</span>
            <span className="text-zinc-500">{m.kind} · {formatKst(m.createdAt)}{m.sentAt ? ` · 발송 ${formatKst(m.sentAt)}` : ""}</span>
          </div>
          <p>제목: {m.subject}</p>
          <pre className="overflow-x-auto whitespace-pre-wrap break-all rounded bg-zinc-100 p-2 text-xs dark:bg-zinc-900">{m.body}</pre>
          {m.error && <p className="text-red-600">오류: {m.error}</p>}
          {m.status === "queued" && (
            <ActionForm action={markSentAction} submitLabel="발송 처리됨" confirm="보호자 이메일로 전달을 마쳤나요?">
              <input type="hidden" name="id" value={m.id} />
            </ActionForm>
          )}
        </article>
      ))}
    </div>
  );
}
