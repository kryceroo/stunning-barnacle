"use client";
import { useActionState, useState } from "react";
import Link from "next/link";

type State = { ok?: boolean; error?: string } | undefined;

type Props = {
  slug: string;
  action: (slug: string, s: State, fd: FormData) => Promise<State>;
  loggedIn: boolean;
  closed: boolean;
  /** 내 현재 예측 (1~99), 없으면 null */
  initial: number | null;
};

const clamp = (n: number) => Math.min(99, Math.max(1, Math.round(n)));

export function ForecastForm({ slug, action, loggedIn, closed, initial }: Props) {
  const [state, formAction, pending] = useActionState(action.bind(null, slug), undefined);
  const [prob, setProb] = useState<number>(initial ?? 50);
  const [text, setText] = useState("");

  if (closed) {
    return (
      <p className="rounded-lg bg-zinc-100 p-4 text-sm text-zinc-600 dark:bg-zinc-900 dark:text-zinc-400">
        예측이 마감된 질문입니다. 더 이상 예측을 입력하거나 수정할 수 없습니다.
      </p>
    );
  }
  if (!loggedIn) {
    return (
      <Link
        href={`/login?next=${encodeURIComponent(`/questions/${slug}`)}`}
        className="block rounded-md bg-zinc-900 py-2.5 text-center text-sm text-white dark:bg-zinc-100 dark:text-zinc-900"
      >
        로그인하고 예측하기
      </Link>
    );
  }

  return (
    <form action={formAction} className="flex flex-col gap-3 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
      <div className="flex items-center justify-between">
        <label htmlFor="prob-range" className="text-sm font-medium">
          {initial != null ? `내 예측 수정 (현재 ${initial}%)` : "내 예측"}
        </label>
        <span className="flex items-center gap-1">
          <input
            aria-label="확률 숫자 입력"
            type="number" min={1} max={99} step={1} value={prob}
            onChange={(e) => setProb(e.target.value === "" ? 50 : clamp(Number(e.target.value)))}
            className="w-16 rounded-md border border-zinc-300 px-2 py-1 text-right tabular-nums dark:border-zinc-700 dark:bg-zinc-900"
          />
          <span className="text-sm">%</span>
        </span>
      </div>
      <input
        id="prob-range" aria-label="확률 슬라이더 (1~99%)" aria-valuetext={`${prob}%`} type="range" min={1} max={99} step={1} value={prob}
        onChange={(e) => setProb(clamp(Number(e.target.value)))}
        className="w-full accent-zinc-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:accent-zinc-100"
      />
      <input type="hidden" name="probability" value={prob} />
      <div className="flex justify-between text-[11px] text-zinc-500"><span>1% (거의 없음)</span><span>99% (거의 확실)</span></div>

      <div className="flex flex-col gap-1">
        <label htmlFor="rationale" className="sr-only">근거 한 줄 (선택)</label>
        <input
          id="rationale" name="rationale" maxLength={280} value={text} onChange={(e) => setText(e.target.value)}
          placeholder="근거 한 줄 (선택)"
          className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
        />
        <span className="self-end text-xs tabular-nums text-zinc-500">{text.length}/280</span>
      </div>

      {state?.error && <p className="text-sm text-red-700 dark:text-red-400" role="alert">{state.error}</p>}
      {state?.ok && !state.error && <p className="text-sm text-emerald-700 dark:text-emerald-400" role="status">예측이 저장되었습니다.</p>}
      <button disabled={pending} className="rounded-md bg-zinc-900 py-2 text-sm text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900">
        {pending ? "저장 중…" : "예측 제출"}
      </button>
      <p className="text-xs text-zinc-500">마감 전까지 얼마든지 수정할 수 있고, 모든 수정 이력이 점수에 반영됩니다.</p>
    </form>
  );
}
