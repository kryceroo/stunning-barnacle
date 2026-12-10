"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth/session";
import { createBulkDrafts, parseBulkCsv, validateBulk, type BulkRowResult } from "@/lib/admin/bulk";

export type ImportState = {
  parseErrors: { row: number; message: string }[];
  results: BulkRowResult[];
  titles: string[];
  allOk: boolean;
  error?: string;
};

const MAX_CHARS = 500_000;

export async function validateImportAction(csv: string): Promise<ImportState> {
  await requireAdmin();
  if (typeof csv !== "string" || csv.length > MAX_CHARS) {
    return { parseErrors: [], results: [], titles: [], allOk: false, error: "입력이 너무 깁니다" };
  }
  const p = parseBulkCsv(csv);
  if (p.errors.length) return { parseErrors: p.errors, results: [], titles: [], allOk: false };
  const results = await validateBulk(p.rows);
  return {
    parseErrors: [], results, titles: p.rows.map((r) => r.title),
    allOk: results.length > 0 && results.every((r) => r.ok),
  };
}

export async function createImportAction(csv: string): Promise<ImportState> {
  const admin = await requireAdmin();
  if (typeof csv !== "string" || csv.length > MAX_CHARS) {
    return { parseErrors: [], results: [], titles: [], allOk: false, error: "입력이 너무 깁니다" };
  }
  const p = parseBulkCsv(csv);
  if (p.errors.length) return { parseErrors: p.errors, results: [], titles: [], allOk: false };
  const r = await createBulkDrafts(p.rows, admin.id);
  if (!r.ok) {
    return { parseErrors: [], results: r.results, titles: p.rows.map((x) => x.title), allOk: false, error: "검증에 실패해 아무것도 만들지 않았습니다" };
  }
  revalidatePath("/admin/questions");
  redirect("/admin/questions?status=draft");
}
