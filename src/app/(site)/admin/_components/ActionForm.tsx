"use client";
import { startTransition, useActionState } from "react";
import type { ActionState } from "../state";

type Props = {
  action: (s: ActionState, fd: FormData) => Promise<ActionState>;
  children?: React.ReactNode;
  submitLabel: string;
  pendingLabel?: string;
  confirm?: string;
  className?: string;
  buttonClassName?: string;
};

export const btn = "rounded-md bg-zinc-900 px-3 py-1.5 text-sm text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900";
export const btnDanger = "rounded-md bg-red-600 px-3 py-1.5 text-sm text-white disabled:opacity-50";
export const btnGhost = "rounded-md border border-zinc-300 px-3 py-1.5 text-sm disabled:opacity-50 dark:border-zinc-700";

export function ActionForm({ action, children, submitLabel, pendingLabel = "처리 중…", confirm, className, buttonClassName = btn }: Props) {
  const [state, formAction, pending] = useActionState(action, undefined);
  return (
    <form
      className={className ?? "flex flex-col gap-2"}
      // action prop 대신 직접 제출: React 19 의 폼 자동 초기화를 막아 검증 실패 시 입력값을 유지한다
      onSubmit={(e) => {
        e.preventDefault();
        if (confirm && !window.confirm(confirm)) return;
        const fd = new FormData(e.currentTarget);
        startTransition(() => formAction(fd));
      }}
    >
      {children}
      {state?.error && <p className="text-sm text-red-600" role="alert">{state.error}</p>}
      {state?.issues && state.issues.length > 0 && (
        <ul className="list-disc pl-5 text-sm text-red-600">
          {state.issues.map((i, k) => <li key={k}>{i.message}{i.match ? ` (“${i.match}”)` : ""}</li>)}
        </ul>
      )}
      {state?.message && <p className="text-sm text-green-700 dark:text-green-400">{state.message}</p>}
      <div><button disabled={pending} className={buttonClassName}>{pending ? pendingLabel : submitLabel}</button></div>
    </form>
  );
}
