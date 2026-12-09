import { SiteHeader } from "@/components/SiteHeader";

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6">{children}</main>
      <footer className="border-t border-zinc-200 py-6 text-center text-xs text-zinc-500 dark:border-zinc-800">
        참가비·유료 포인트·현금화 없음 · 국내 공직선거 질문 없음 ·{" "}
        <a href="/terms" className="underline">약관</a> · <a href="/privacy" className="underline">개인정보</a> ·{" "}
        <a href="/rules" className="underline">예측 규칙</a>
      </footer>
    </>
  );
}
