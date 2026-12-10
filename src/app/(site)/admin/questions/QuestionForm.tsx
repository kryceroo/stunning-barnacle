"use client";
import { useRef, useState } from "react";
import { QUESTION_TEMPLATES } from "@/lib/admin/bulk-logic";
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
  const [tplKey, setTplKey] = useState("");
  const tpl = QUESTION_TEMPLATES.find((t) => t.key === tplKey);
  const titleRef = useRef<HTMLInputElement>(null);
  const criteriaRef = useRef<HTMLTextAreaElement>(null);
  const sourceRef = useRef<HTMLInputElement>(null);
  const catRef = useRef<HTMLSelectElement>(null);
  const applyTemplate = () => {
    if (!tpl) return;
    if (titleRef.current) titleRef.current.value = tpl.titlePattern;
    if (criteriaRef.current) criteriaRef.current.value = tpl.criteriaPattern;
    if (sourceRef.current) sourceRef.current.value = tpl.sourceHint;
    if (catRef.current && tpl.category) catRef.current.value = tpl.category;
  };
  return (
    <ActionForm action={action} submitLabel={submitLabel} className="flex max-w-2xl flex-col gap-3">
      {!values.id && (
        <div className="flex flex-col gap-1 rounded-md border border-dashed border-zinc-300 p-3 text-sm dark:border-zinc-700">
          <label className="flex flex-col gap-1">템플릿에서 시작 (선택)
            <select className={inputCls} value={tplKey} onChange={(e) => setTplKey(e.target.value)}>
              <option value="">템플릿 없음</option>
              {QUESTION_TEMPLATES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
            </select></label>
          {tpl && (
            <div className="flex flex-col gap-1 text-xs text-zinc-500">
              <p>제목 예시와 판정 기준 안내가 입력란 안내 문구로 표시됩니다. {"{빈칸}"} 부분을 실제 내용으로 바꿔 쓰세요.</p>
              <div><button type="button" onClick={applyTemplate} className="underline">템플릿 문구를 입력란에 넣기</button></div>
            </div>
          )}
        </div>
      )}
      {values.id && <input type="hidden" name="id" value={values.id} />}
      <label className="flex flex-col gap-1 text-sm">제목
        <input ref={titleRef} className={inputCls} name="title" defaultValue={values.title} required maxLength={120} placeholder={tpl?.titlePattern} /></label>
      <label className="flex flex-col gap-1 text-sm">분야
        <select ref={catRef} className={inputCls} name="category" defaultValue={values.category} required>
          <option value="" disabled>선택</option>
          {(Object.keys(CATEGORY_LABELS) as Category[]).map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}
        </select></label>
      <label className="flex flex-col gap-1 text-sm">설명
        <textarea className={inputCls} name="description" defaultValue={values.description} rows={4} /></label>
      <label className="flex flex-col gap-1 text-sm">판정 기준 (무엇이 YES 인지)
        <textarea ref={criteriaRef} className={inputCls} name="resolutionCriteria" defaultValue={values.resolutionCriteria} rows={3} required placeholder={tpl?.criteriaPattern} /></label>
      <label className="flex flex-col gap-1 text-sm">판정 출처
        <input ref={sourceRef} className={inputCls} name="resolutionSource" defaultValue={values.resolutionSource} required
          placeholder={tpl?.sourceHint ?? "예: 공식 발표, 로이터·연합뉴스 보도"} /></label>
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
