import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth/session";
import { getQuestion } from "@/lib/admin/questions";
import { formatKst, isUuid, toKstLocalInput } from "@/lib/admin/datetime";
import { canEditStatus } from "@/lib/admin/questions-logic";
import { CATEGORY_LABELS } from "@/db/schema";
import { ActionForm, btnDanger, btnGhost } from "../../_components/ActionForm";
import { cardCls, inputCls, STATUS_LABELS } from "../../_components/ui";
import { QuestionForm } from "../QuestionForm";
import { annulAction, closeAction, publishAction, reopenAction, resolveAction, updateQuestionAction } from "../actions";

export default async function AdminQuestionDetail({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const q = await getQuestion(id);
  if (!q) notFound();

  const outcomeRadios = (
    <div className="flex gap-4 text-sm">
      <label className="flex items-center gap-1"><input type="radio" name="outcome" value="yes" required /> YES</label>
      <label className="flex items-center gap-1"><input type="radio" name="outcome" value="no" /> NO</label>
    </div>
  );
  const note = <textarea className={inputCls} name="note" rows={2} placeholder="근거 메모 (출처 링크 등)" required />;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link href="/admin/questions" className="text-sm underline">← 목록</Link>
        <h1 className="mt-1 text-2xl font-semibold">{q.title}</h1>
        <p className="text-sm text-zinc-500">
          {STATUS_LABELS[q.status]} · {CATEGORY_LABELS[q.category]} · slug: {q.slug}
          {q.outcome !== null && <> · 결과 {q.outcome ? "YES" : "NO"} ({formatKst(q.resolvedAt)})</>}
        </p>
        {q.resolutionNote && <p className="mt-1 whitespace-pre-wrap text-sm">판정 메모: {q.resolutionNote}</p>}
        {(q.status === "open" || q.status === "closed" || q.status === "resolved") && (
          <p className="mt-1 text-sm"><Link className="underline" href={`/admin/benchmarks?q=${q.id}`}>비교 확률 관리 →</Link></p>
        )}
      </div>

      <section className={`${cardCls} flex flex-col gap-4`}>
        <h2 className="text-lg font-medium">상태 변경</h2>
        {q.status === "draft" && (
          <ActionForm action={publishAction} submitLabel="공개 (진행 중으로)" className="flex flex-col gap-2">
            <input type="hidden" name="id" value={q.id} />
          </ActionForm>
        )}
        {q.status === "open" && (
          <ActionForm action={closeAction} submitLabel="예측 마감" buttonClassName={btnGhost}
            confirm="지금 예측을 마감할까요? 마감 시각이 지금으로 당겨질 수 있습니다.">
            <input type="hidden" name="id" value={q.id} />
          </ActionForm>
        )}
        {(q.status === "open" || q.status === "closed") && (
          <ActionForm action={resolveAction} submitLabel="판정 확정 및 채점" confirm="판정을 확정하고 채점할까요?">
            <h3 className="text-sm font-medium">판정</h3>
            <input type="hidden" name="id" value={q.id} />
            {outcomeRadios}{note}
            {q.status === "open" && <p className="text-xs text-zinc-500">진행 중 질문은 마감 시각이 지난 뒤에만 판정할 수 있습니다.</p>}
          </ActionForm>
        )}
        {q.status === "resolved" && (
          <ActionForm action={reopenAction} submitLabel="결과 정정 및 재채점" confirm="판정 결과를 바꾸고 재채점할까요?">
            <h3 className="text-sm font-medium">결과 정정 (이의제기 수용 시)</h3>
            <input type="hidden" name="id" value={q.id} />
            {outcomeRadios}
            <textarea className={inputCls} name="note" rows={2} placeholder="정정 사유" required />
          </ActionForm>
        )}
        {q.status !== "annulled" && (
          <ActionForm action={annulAction} submitLabel="무효 처리 (점수 삭제)" buttonClassName={btnDanger}
            confirm="무효 처리하면 이 질문의 점수가 모두 삭제됩니다. 계속할까요?">
            <h3 className="text-sm font-medium">무효 처리</h3>
            <input type="hidden" name="id" value={q.id} />
            <textarea className={inputCls} name="note" rows={2} placeholder="무효 사유" required />
          </ActionForm>
        )}
      </section>

      {canEditStatus(q.status) ? (
        <section>
          <h2 className="mb-2 text-lg font-medium">질문 수정</h2>
          <QuestionForm action={updateQuestionAction} submitLabel="저장" values={{
            id: q.id, title: q.title, description: q.description, category: q.category,
            resolutionCriteria: q.resolutionCriteria, resolutionSource: q.resolutionSource,
            openAt: toKstLocalInput(q.openAt), closeAt: toKstLocalInput(q.closeAt), resolveBy: toKstLocalInput(q.resolveBy),
          }} />
        </section>
      ) : (
        <section className="flex flex-col gap-1 text-sm">
          <h2 className="text-lg font-medium">내용 (수정 불가)</h2>
          <p className="whitespace-pre-wrap">{q.description}</p>
          <p>판정 기준: {q.resolutionCriteria}</p>
          <p>판정 출처: {q.resolutionSource}</p>
          <p>시작 {formatKst(q.openAt)} · 마감 {formatKst(q.closeAt)} · 판정 예정 {formatKst(q.resolveBy)}</p>
        </section>
      )}
    </div>
  );
}
