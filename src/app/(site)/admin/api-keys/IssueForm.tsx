"use client";
import { startTransition, useActionState, useState } from "react";
import { btn, btnGhost } from "../_components/ActionForm";
import { inputCls, cardCls } from "../_components/ui";
import { issueKeyAction, type IssueState } from "./actions";

export function IssueForm() {
  const [state, action, pending] = useActionState<IssueState, FormData>(issueKeyAction, undefined);
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col gap-3">
      {state?.issued && (
        <div className="rounded-lg border-2 border-amber-500 bg-amber-50 p-4 text-sm dark:bg-amber-950" role="status">
          <p className="font-medium">{state.issued.orgName} 키가 발급되었습니다.</p>
          <p className="mt-1 font-semibold text-red-700 dark:text-red-400">이 키는 지금만 볼 수 있고, 다시 볼 수 없습니다. 안전한 곳에 바로 복사해 두세요.</p>
          <code className="mt-2 block break-all rounded bg-white p-2 font-mono dark:bg-zinc-900">{state.issued.key}</code>
          <button type="button" className={`${btnGhost} mt-2`}
            onClick={async () => { await navigator.clipboard.writeText(state.issued!.key); setCopied(true); }}>
            {copied ? "복사됨" : "복사"}
          </button>
        </div>
      )}
      <form className={`${cardCls} flex flex-col gap-2`}
        onSubmit={(e) => { e.preventDefault(); setCopied(false); const fd = new FormData(e.currentTarget); startTransition(() => action(fd)); }}>
        <h2 className="text-lg font-medium">새 키 발급</h2>
        <input className={inputCls} name="orgName" placeholder="조직명" required maxLength={100} />
        <div className="flex gap-2">
          <select className={inputCls} name="plan" defaultValue="pilot">
            <option value="pilot">파일럿(무료)</option><option value="paid">유료</option>
          </select>
          <input className={inputCls} name="rateLimitPerMin" type="number" min={1} max={10000} defaultValue={60} required aria-label="분당 한도" />
        </div>
        <input className={inputCls} name="note" placeholder="메모 (선택)" maxLength={500} />
        {state?.error && <p className="text-sm text-red-600" role="alert">{state.error}</p>}
        <div><button disabled={pending} className={btn}>{pending ? "발급 중…" : "발급"}</button></div>
      </form>
    </div>
  );
}
