import Link from "next/link";
import { requireAdmin } from "@/lib/auth/session";
import { listQuestions } from "@/lib/admin/questions";
import { formatKst } from "@/lib/admin/datetime";
import { CATEGORY_LABELS, type QuestionStatus } from "@/db/schema";
import { BulkPublishForm } from "./BulkPublishForm";
import { STATUS_LABELS, tdCls, thCls } from "../_components/ui";

const STATUSES = Object.keys(STATUS_LABELS) as QuestionStatus[];

export default async function AdminQuestionsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  await requireAdmin();
  const { status } = await searchParams;
  const filter = STATUSES.find((s) => s === status);
  const rows = await listQuestions(filter);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">질문 관리</h1>
        <div className="flex gap-2">
          <Link href="/admin/questions/import" className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm dark:border-zinc-700">일괄 입력</Link>
          <Link href="/admin/questions/new" className="rounded-md bg-zinc-900 px-3 py-1.5 text-sm text-white dark:bg-zinc-100 dark:text-zinc-900">새 질문</Link>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 text-sm">
        <Link href="/admin/questions" className={!filter ? "font-semibold underline" : "underline"}>전체</Link>
        {STATUSES.map((s) => (
          <Link key={s} href={`/admin/questions?status=${s}`} className={filter === s ? "font-semibold underline" : "underline"}>{STATUS_LABELS[s]}</Link>
        ))}
      </div>
      {rows.some((q) => q.status === "draft") && <BulkPublishForm />}
      <div className="overflow-x-auto"><table className="w-full min-w-[40rem] text-sm">
        <thead className="border-b border-zinc-200 dark:border-zinc-800"><tr>
          <th className={thCls}><span className="sr-only">선택</span></th><th className={thCls}>제목</th><th className={thCls}>분야</th><th className={thCls}>상태</th>
          <th className={thCls}>마감</th><th className={thCls}>판정 예정</th><th className={thCls}>결과</th></tr></thead>
        <tbody>
          {rows.map((q) => (
            <tr key={q.id} className="border-b border-zinc-100 dark:border-zinc-900">
              <td className={tdCls}>{q.status === "draft" && <input type="checkbox" form="bulk-publish" name="ids" value={q.id} aria-label={`${q.title} 선택`} />}</td>
              <td className={tdCls}><Link className="underline" href={`/admin/questions/${q.id}`}>{q.title}</Link></td>
              <td className={tdCls}>{CATEGORY_LABELS[q.category]}</td>
              <td className={tdCls}>{STATUS_LABELS[q.status]}</td>
              <td className={tdCls}>{formatKst(q.closeAt)}</td>
              <td className={tdCls}>{formatKst(q.resolveBy)}</td>
              <td className={tdCls}>{q.outcome === null ? "-" : q.outcome ? "YES" : "NO"}</td>
            </tr>
          ))}
          {rows.length === 0 && <tr><td className={tdCls} colSpan={7}>질문이 없습니다.</td></tr>}
        </tbody>
      </table></div>
    </div>
  );
}
