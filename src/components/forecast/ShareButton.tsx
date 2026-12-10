"use client";

import { useState } from "react";

/** 질문 공유. navigator.share 가 있으면 사용, 없으면 링크 복사. */
export function ShareButton({ title, text, url }: { title: string; text: string; url: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  async function onClick() {
    try {
      if (typeof navigator.share === "function") {
        await navigator.share({ title, text, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setState("copied");
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return; // 사용자가 공유 창을 닫음
      setState("failed");
    }
    setTimeout(() => setState("idle"), 2500);
  }

  return (
    <span className="inline-flex items-center gap-2">
      <button type="button" onClick={onClick}
        className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:border-zinc-700 dark:hover:bg-zinc-900">
        공유하기
      </button>
      <span role="status" aria-live="polite" className="text-xs text-zinc-500">
        {state === "copied" ? "복사됨" : state === "failed" ? "복사하지 못했습니다. 주소창의 링크를 직접 복사하세요." : ""}
      </span>
    </span>
  );
}
