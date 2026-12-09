"use client";
import { ActionForm } from "../_components/ActionForm";
import { inputCls } from "../_components/ui";
import { CATEGORY_LABELS, type Category } from "@/db/schema";
import type { ActionState } from "../state";

export type QuestionFormValues = {
  id?: string; title: string; description: string; category: Category | "";
  resolutionCriteria: string; resolutionSource: string; openAt: string; closeAt: string; resolveBy: string;
};

export function QuestionForm({ action, values, submitLabel }: {
  action: (s: ActionState, fd: FormData) => Promise<ActionState>;
  values: QuestionFormValues; submitLabel: string;
}) {
  return (
    <ActionForm action={action} submitLabel={submitLabel} className="flex max-w-2xl flex-col gap-3">
      {values.id && <input type="hidden" name="id" value={values.id} />}
      <label className="flex flex-col gap-1 text-sm">제목
        <input className={inputCls} name="title" defaultValue={values.title} required maxLength={120} /></label>
      <label className="flex flex-col gap-1 text-sm">분야
        <select className={inputCls} name="category" defaultValue={values.category} required>
          <option value="" disabled>선택</option>
          {(Object.keys(CATEGORY_LABELS) as Category[]).map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}
        </select></label>
      <label className="flex flex-col gap-1 text-sm">설명
        <textarea className={inputCls} name="description" defaultValue={values.description} rows={4} /></label>
      <label className="flex flex-col gap-1 text-sm">판정 기준 (무엇이 YES 인지)
        <textarea className={inputCls} name="resolutionCriteria" defaultValue={values.resolutionCriteria} rows={3} required /></label>
      <label className="flex flex-col gap-1 text-sm">판정 출처
        <input className={inputCls} name="resolutionSource" defaultValue={values.resolutionSource} required
          placeholder="예: 공식 발표, 로이터·연합뉴스 보도" /></label>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="flex flex-col gap-1 text-sm">예측 시작 (KST)
          <input className={inputCls} type="datetime-local" name="openAt" defaultValue={values.openAt} required /></label>
        <label className="flex flex-col gap-1 text-sm">예측 마감 (KST)
          <input className={inputCls} type="datetime-local" name="closeAt" defaultValue={values.closeAt} required /></label>
        <label className="flex flex-col gap-1 text-sm">판정 예정일 (KST)
          <input className={inputCls} type="datetime-local" name="resolveBy" defaultValue={values.resolveBy} required /></label>
      </div>
      <p className="text-xs text-zinc-500">저장 시 준법 검사(국내 공직선거·금칙어·개인 혐의)를 실행합니다. 시작 &lt; 마감 ≤ 판정 예정일.</p>
    </ActionForm>
  );
}
