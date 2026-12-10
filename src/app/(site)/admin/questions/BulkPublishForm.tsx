"use client";
import { startTransition, useActionState } from "react";
import { btn } from "../_components/ActionForm";
import { publishSelectedAction } from "./actions";

/** 표 밖 체크박스(form="bulk-publish")를 모아 제출한다 */
export function BulkPublishForm() {
  const [state, formAction, pending] = useActionState(publishSelectedAction, undefined);
  return (
    <form id="bulk-publish" className="flex flex-col gap-1"
      onSubmit={(e) => {
        e.preventDefault();
        if (!window.confirm("선택한 초안을 공개합니다. 준법·날짜 검사를 다시 실행하며 실패한 질문은 초안으로 남습니다.")) return;
        const fd = new FormData(e.currentTarget);
        startTransition(() => formAction(fd));
      }}>
      <div><button disabled={pending} className={btn}>{pending ? "공개 중…" : "선택 공개"}</button></div>
      {state?.error && <p className="text-sm text-red-600" role="alert">{state.error}</p>}
      {state?.message && <p className="text-sm text-green-700 dark:text-green-400">{state.message}</p>}
    </form>
  );
}
