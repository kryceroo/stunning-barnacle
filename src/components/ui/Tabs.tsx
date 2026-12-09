import Link from "next/link";

export type TabItem = { label: string; href: string; active: boolean };

/** 링크 기반 탭 (서버 컴포넌트, searchParams 로 상태 유지) */
export function Tabs({ items, size = "md", label = "필터" }: { items: TabItem[]; size?: "sm" | "md"; label?: string }) {
  const pad = size === "sm" ? "px-2.5 py-1 text-xs" : "px-3 py-1.5 text-sm";
  return (
    <nav aria-label={label} className="flex flex-wrap gap-1.5">
      {items.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          aria-current={t.active ? "page" : undefined}
          className={`rounded-full border ${pad} focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${t.active
            ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900"
            : "border-zinc-300 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-800"}`}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
