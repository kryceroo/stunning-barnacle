import Link from "next/link";
import { requireAdmin } from "@/lib/auth/session";
import { listBenchmarks } from "@/lib/benchmarks";
import { listBenchmarkableQuestions } from "@/lib/benchmarks/questions";
import { formatKst, isUuid, toKstLocalInput } from "@/lib/admin/datetime";
import { ActionForm, btnDanger } from "../_components/ActionForm";
import { cardCls, inputCls, STATUS_LABELS, tdCls, thCls } from "../_components/ui";
import { addBenchmarkAction, deleteBenchmarkAction } from "./actions";

export const metadata = { title: "비교 확률 · 관리자" };

export default async function AdminBenchmarksPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requireAdmin();
  const { q } = await searchParams;
  const qs = await listBenchmarkableQuestions();
  const selected = q && isUuid(q) ? qs.find((x) => x.id === q) : undefined;
  const rows = selected ? await listBenchmarks(selected.id) : [];
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">비교 확률</h1>
      <form className="flex gap-2" method="get">
        <select name="q" defaultValue={selected?.id ?? ""} className={inputCls} aria-label="질문 선택">
          <option value="">질문을 선택하세요</option>
          {qs.map((x) => <option key={x.id} value={x.id}>[{STATUS_LABELS[x.status]}] {x.title}</option>)}
        </select>
        <button className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm dark:border-zinc-700">보기</button>
      </form>
      {q && !selected && <p className="text-sm text-red-600">해당 질문을 찾을 수 없거나 비교 확률을 관리할 수 없는 상태입니다.</p>}
      {selected && (
        <>
          <p className="text-sm text-zinc-500">
            <Link className="underline" href={`/admin/questions/${selected.id}`}>{selected.title}</Link> · 마감 {formatKst(selected.closeAt)}
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-zinc-200 dark:border-zinc-800">
                {["출처", "확률", "관측 시각 (KST)", "URL", "메모", ""].map((h) => <th key={h} className={thCls}>{h}</th>)}
              </tr></thead>
              <tbody>
                {rows.length === 0 && <tr><td className={tdCls} colSpan={6}>등록된 비교 확률이 없습니다.</td></tr>}
                {rows.map((b) => (
                  <tr key={b.id} className="border-b border-zinc-100 dark:border-zinc-900">
                    <td className={tdCls}>{b.source}</td>
                    <td className={tdCls}>{(b.probability * 100).toFixed(1)}%</td>
                    <td className={tdCls}>{formatKst(b.observedAt)}{b.observedAt > selected.closeAt && <span className="text-xs text-amber-600"> (마감 후: 비교 제외)</span>}</td>
                    <td className={tdCls}>{b.url ? <a className="underline" href={b.url} target="_blank" rel="noopener noreferrer">링크</a> : "-"}</td>
                    <td className={tdCls}>{b.note ?? "-"}</td>
                    <td className={tdCls}>
                      <ActionForm action={deleteBenchmarkAction} submitLabel="삭제" buttonClassName={btnDanger} confirm="이 비교 확률을 삭제할까요?">
                        <input type="hidden" name="id" value={b.id} />
                      </ActionForm>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <section className={cardCls}>
            <h2 className="mb-2 text-lg font-medium">비교 확률 추가</h2>
            <ActionForm action={addBenchmarkAction} submitLabel="추가">
              <input type="hidden" name="questionId" value={selected.id} />
              <input className={inputCls} name="source" placeholder="출처 (예: Polymarket)" required maxLength={40} />
              <input className={inputCls} name="percent" type="number" step="0.1" min={0} max={100} placeholder="확률 (%)" required />
              <label className="text-xs text-zinc-500">관측 시각 (KST)
                <input className={inputCls} name="observedAt" type="datetime-local" defaultValue={toKstLocalInput(new Date())} required />
              </label>
              <input className={inputCls} name="url" type="url" placeholder="URL (선택, http/https)" maxLength={500} />
              <input className={inputCls} name="note" placeholder="메모 (선택)" maxLength={500} />
            </ActionForm>
          </section>
        </>
      )}
    </div>
  );
}
