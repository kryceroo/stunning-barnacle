"use client";

import { useState } from "react";

/** 질문 상세에 붙이는 위젯 iframe 코드 복사 컴포넌트. origin 은 현재 사이트에서 가져온다 */
export function EmbedCode({ slug, origin }: { slug: string; origin?: string }) {
  const [copied, setCopied] = useState(false);
  const base = origin ?? (typeof window !== "undefined" ? window.location.origin : "");
  const code = `<iframe src="${base}/embed/q/${encodeURIComponent(slug)}" width="100%" height="320" style="border:0;max-width:560px" loading="lazy" title="국제정세 예측 위젯"></iframe>`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <details className="rounded border border-zinc-200 p-3 text-sm dark:border-zinc-800">
      <summary className="cursor-pointer font-medium">이 예측 퍼가기 (위젯)</summary>
      <p className="mt-2 text-xs text-zinc-500">아래 코드를 블로그나 기사에 붙여 넣으면 현재 평균·정예 확률이 표시됩니다.</p>
      <textarea readOnly value={code} rows={3} onFocus={(e) => e.currentTarget.select()}
        className="mt-2 w-full rounded border border-zinc-300 bg-zinc-50 p-2 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-900" />
      <button type="button" onClick={copy} className="mt-2 rounded bg-zinc-900 px-3 py-1 text-xs text-white dark:bg-zinc-100 dark:text-zinc-900">
        {copied ? "복사됨" : "코드 복사"}
      </button>
    </details>
  );
}
