import { CATEGORY_LABELS, type Category } from "@/db/schema";

export function CategoryChip({ category }: { category: Category }) {
  return (
    <span className="inline-block rounded-full bg-zinc-100 px-2 py-0.5 text-xs text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
      {CATEGORY_LABELS[category]}
    </span>
  );
}
