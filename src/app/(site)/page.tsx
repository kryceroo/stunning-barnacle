import Link from "next/link";
import { CATEGORY_LABELS, categoryEnum, type Category, type QuestionStatus } from "@/db/schema";
import { listQuestions } from "@/lib/questions/queries";
import { CategoryChip } from "@/components/ui/CategoryChip";
import { ChangeIndicator } from "@/components/ui/ChangeIndicator";
import { ProbabilityBadge } from "@/components/ui/ProbabilityBadge";
import { Tabs } from "@/components/ui/Tabs";
import { formatDateKst } from "@/components/ui/format";

export const dynamic = "force-dynamic";

const STATUS_TABS: { key: string; label: string; status: QuestionStatus }[] = [
  { key: "open", label: "진행 중", status: "open" },
  { key: "closed", label: "마감", status: "closed" },
  { key: "resolved", label: "판정 완료", status: "resolved" },
];

const EMPTY: Record<string, string> = {
  open: "진행 중인 질문이 없습니다.",
  closed: "마감되어 판정을 기다리는 질문이 없습니다.",
  resolved: "판정이 끝난 질문이 아직 없습니다.",
};

type SP = { category?: string; status?: string };

function href(category: string | undefined, status: string) {
  const q = new URLSearchParams();
  if (category) q.set("category", category);
  if (status !== "open") q.set("status", status);
  const s = q.toString();
  return s ? `/?${s}` : "/";
}

export default async function HomePage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const category = (categoryEnum.enumValues as readonly string[]).includes(sp.category ?? "")
    ? (sp.category as Category) : undefined;
  const tab = STATUS_TABS.find((t) => t.key === sp.status) ?? STATUS_TABS[0];

  const questions = await listQuestions({ status: tab.status, category, limit: 50 });

  return (
    <div className="flex flex-col gap-5">
      <header>
        <h1 className="text-2xl font-semibold">국제정세 예측</h1>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          질문마다 1~99% 확률을 입력하세요. 판정 후 브라이어 점수로 순위가 매겨집니다. 무료입니다.
        </p>
      </header>

      <div className="flex flex-col gap-3">
        <Tabs label="질문 상태" items={STATUS_TABS.map((t) => ({ label: t.label, href: href(category, t.key), active: t.key === tab.key }))} />
        <Tabs size="sm" label="분야" items={[
          { label: "전체 분야", href: href(undefined, tab.key), active: !category },
          ...categoryEnum.enumValues.map((c) => ({
            label: CATEGORY_LABELS[c], href: href(c, tab.key), active: c === category,
          })),
        ]} />
      </div>

      {questions.length === 0 ? (
        <p className="rounded-lg border border-dashed border-zinc-300 py-16 text-center text-sm text-zinc-500 dark:border-zinc-700">
          {EMPTY[tab.key]}
        </p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {questions.map((q) => (
            <li key={q.id}>
              <Link
                href={`/questions/${q.slug}`}
                className="flex h-full flex-col gap-3 rounded-lg border border-zinc-200 p-4 hover:border-zinc-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:border-zinc-800 dark:hover:border-zinc-600"
              >
                <div className="flex items-center justify-between gap-2">
                  <CategoryChip category={q.category} />
                  {q.status === "resolved" && q.outcome != null && (
                    <span className="text-xs font-medium">결과: {q.outcome ? "YES" : "NO"}</span>
                  )}
                </div>
                <h2 className="font-medium leading-snug">{q.title}</h2>
                <div className="mt-auto flex items-end gap-5">
                  <div className="flex flex-col gap-1">
                    <ProbabilityBadge value={q.aggregate?.mean} size="lg" label="평균 확률" />
                    <ChangeIndicator diff={q.change24h} />
                  </div>
                  <ProbabilityBadge value={q.aggregate?.elite} label="정예 예측" />
                </div>
                <div className="flex justify-between text-xs text-zinc-500">
                  <span>예측자 {q.aggregate?.forecasterCount ?? 0}명</span>
                  <span>마감 {formatDateKst(q.closeAt)}</span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
