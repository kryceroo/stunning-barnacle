"use client";
import { useActionState, useState } from "react";

type State = { ok?: boolean; error?: string } | undefined;

export function DisputeForm({ slug, action }: {
  slug: string; action: (slug: string, s: State, fd: FormData) => Promise<State>;
}) {
  const [state, formAction, pending] = useActionState(action.bind(null, slug), undefined);
  const [text, setText] = useState("");
  if (state?.ok) return <p className="text-sm text-emerald-700 dark:text-emerald-400" role="status">이의제기가 접수되었습니다.</p>;
  return (
    <form action={formAction} className="flex flex-col gap-2">
      <textarea
        name="body" aria-label="이의제기 내용" rows={4} minLength={10} maxLength={1000} required value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="판정이 기준과 다르다고 생각하는 이유와 근거 출처를 적어주세요 (10~1000자)"
        className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
      />
      <span className="self-end text-xs tabular-nums text-zinc-500">{text.length}/1000</span>
      {state?.error && <p className="text-sm text-red-700 dark:text-red-400" role="alert">{state.error}</p>}
      <button disabled={pending} className="self-start rounded-md border border-zinc-400 px-4 py-1.5 text-sm disabled:opacity-50">
        {pending ? "제출 중…" : "이의제기 제출"}
      </button>
    </form>
  );
}
