"use client";
import { ActionForm } from "../admin/_components/ActionForm";
import { CATEGORY_LABELS } from "@/db/schema";
import { submitHostQuestionAction } from "./actions";

const input = "w-full rounded-md border border-zinc-300 px-3 py-2 text-sm disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900";

export function HostForm({ disabled }: { disabled: boolean }) {
  return (
    <fieldset disabled={disabled} className="contents">
    <ActionForm action={submitHostQuestionAction} submitLabel="심사 요청" pendingLabel="제출 중…" className="flex flex-col gap-3">
      <div className="flex flex-col gap-3">
        <label className="flex flex-col gap-1 text-sm">제목
          <input name="title" required maxLength={120} className={input} placeholder="예: 2027년 1월 말까지 …할까?" /></label>
        <label className="flex flex-col gap-1 text-sm">설명
          <textarea name="description" rows={3} maxLength={1000} className={input} /></label>
        <label className="flex flex-col gap-1 text-sm">분야
          <select name="category" required defaultValue="" className={input}>
            <option value="" disabled>선택</option>
            {Object.entries(CATEGORY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select></label>
        <label className="flex flex-col gap-1 text-sm">판정 기준 (누가 봐도 같은 결론이 나도록 구체적으로)
          <textarea name="resolutionCriteria" required rows={3} maxLength={1000} className={input} /></label>
        <label className="flex flex-col gap-1 text-sm">판정 출처
          <input name="resolutionSource" required maxLength={300} className={input} placeholder="예: 유엔 공식 발표, 주요 통신사 보도" /></label>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="flex flex-col gap-1 text-sm">공개 시각 (KST)<input name="openAt" type="datetime-local" required className={input} /></label>
          <label className="flex flex-col gap-1 text-sm">예측 마감 (KST)<input name="closeAt" type="datetime-local" required className={input} /></label>
          <label className="flex flex-col gap-1 text-sm">판정 예정 (KST)<input name="resolveBy" type="datetime-local" required className={input} /></label>
        </div>
      </div>
    </ActionForm>
    </fieldset>
  );
}
