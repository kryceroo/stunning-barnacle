"use client";
import { startTransition, useActionState, useState } from "react";

type State = { ok?: boolean; error?: string } | undefined;

const REASONS: [string, string][] = [
  ["defamation", "명예훼손·비방"], ["election", "국내 선거 관련"], ["illegal", "불법·유해"], ["misleading", "오해 소지"], ["other", "기타"],
];

export function ReportForm({ slug, action }: {
  slug: string; action: (slug: string, s: State, fd: FormData) => Promise<State>;
}) {
  const [state, formAction, pending] = useActionState(action.bind(null, slug), undefined);
  const [text, setText] = useState("");
  if (state?.ok) return <p className="text-sm text-emerald-700 dark:text-emerald-400" role="status">신고가 접수되었습니다. 운영팀이 검토합니다.</p>;
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); startTransition(() => formAction(fd)); }}
    >
      <label className="flex flex-col gap-1 text-sm">신고 사유
        <select name="reason" required defaultValue="" className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900">
          <option value="" disabled>선택</option>
          {REASONS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>
      <textarea name="detail" aria-label="신고 상세 내용" rows={3} maxLength={300} value={text} onChange={(e) => setText(e.target.value)}
        placeholder="상세 내용 (선택, 300자 이내)" className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900" />
      <span className="self-end text-xs tabular-nums text-zinc-500">{text.length}/300</span>
      {state?.error && <p className="text-sm text-red-700 dark:text-red-400" role="alert">{state.error}</p>}
      <button disabled={pending} className="self-start rounded-md border border-zinc-400 px-4 py-1.5 text-sm disabled:opacity-50">{pending ? "접수 중…" : "신고 제출"}</button>
    </form>
  );
}
