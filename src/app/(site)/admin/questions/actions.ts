"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { CATEGORY_LABELS, type Category } from "@/db/schema";
import { requireAdmin } from "@/lib/auth/session";
import { parseKstLocal, isUuid } from "@/lib/admin/datetime";
import {
  annulQuestion, closeQuestion, createQuestion, publishQuestion, reopenResolution,
  resolveQuestion, updateQuestion, type AdminResult, type QuestionInput,
} from "@/lib/admin/questions";
import type { ActionState } from "../state";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "");

function parseForm(fd: FormData): { ok: true; input: QuestionInput } | { ok: false; error: string } {
  const category = str(fd, "category");
  if (!(category in CATEGORY_LABELS)) return { ok: false, error: "분야를 선택하세요" };
  const openAt = parseKstLocal(str(fd, "openAt"));
  const closeAt = parseKstLocal(str(fd, "closeAt"));
  const resolveBy = parseKstLocal(str(fd, "resolveBy"));
  if (!openAt || !closeAt || !resolveBy) return { ok: false, error: "예측 시작·마감·판정 예정일을 모두 입력하세요" };
  return {
    ok: true,
    input: {
      title: str(fd, "title"), description: str(fd, "description"), category: category as Category,
      resolutionCriteria: str(fd, "resolutionCriteria"), resolutionSource: str(fd, "resolutionSource"),
      openAt, closeAt, resolveBy,
    },
  };
}

const toState = (r: AdminResult, message: string): ActionState =>
  r.ok ? { message } : { error: r.message, issues: r.issues };

function idOf(fd: FormData): string | null {
  const id = str(fd, "id");
  return isUuid(id) ? id : null;
}

export async function createQuestionAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const p = parseForm(fd);
  if (!p.ok) return { error: p.error };
  const r = await createQuestion(p.input, admin.id);
  if (!r.ok) return { error: r.message, issues: r.issues };
  revalidatePath("/admin/questions");
  redirect(`/admin/questions/${r.id}`);
}

export async function updateQuestionAction(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = idOf(fd);
  if (!id) return { error: "잘못된 요청입니다" };
  const p = parseForm(fd);
  if (!p.ok) return { error: p.error };
  const r = await updateQuestion(id, p.input);
  revalidatePath(`/admin/questions/${id}`);
  return toState(r, "저장했습니다");
}

export async function publishAction(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = idOf(fd);
  if (!id) return { error: "잘못된 요청입니다" };
  const r = await publishQuestion(id);
  revalidatePath(`/admin/questions/${id}`); revalidatePath("/admin/questions");
  return toState(r, "공개했습니다");
}

export async function closeAction(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = idOf(fd);
  if (!id) return { error: "잘못된 요청입니다" };
  const r = await closeQuestion(id);
  revalidatePath(`/admin/questions/${id}`); revalidatePath("/admin/questions");
  return toState(r, "마감했습니다");
}

export async function resolveAction(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = idOf(fd);
  const outcome = str(fd, "outcome");
  if (!id || (outcome !== "yes" && outcome !== "no")) return { error: "YES 또는 NO 를 선택하세요" };
  const r = await resolveQuestion(id, outcome === "yes", str(fd, "note"));
  revalidatePath(`/admin/questions/${id}`); revalidatePath("/admin/questions"); revalidatePath("/admin");
  return toState(r, "판정하고 채점했습니다");
}

export async function annulAction(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = idOf(fd);
  if (!id) return { error: "잘못된 요청입니다" };
  const r = await annulQuestion(id, str(fd, "note"));
  revalidatePath(`/admin/questions/${id}`); revalidatePath("/admin/questions");
  return toState(r, "무효 처리하고 점수를 삭제했습니다");
}

export async function reopenAction(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = idOf(fd);
  const outcome = str(fd, "outcome");
  if (!id || (outcome !== "yes" && outcome !== "no")) return { error: "YES 또는 NO 를 선택하세요" };
  const r = await reopenResolution(id, outcome === "yes", str(fd, "note"));
  revalidatePath(`/admin/questions/${id}`);
  return toState(r, "결과를 정정하고 재채점했습니다");
}

/** 목록에서 고른 초안을 한꺼번에 공개 (각각 publishQuestion 재사용, 부분 성공 허용) */
export async function publishSelectedAction(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const ids = [...new Set(fd.getAll("ids").map(String).filter(isUuid))].slice(0, 100);
  if (!ids.length) return { error: "공개할 초안을 선택하세요" };
  let ok = 0;
  const failed: string[] = [];
  for (const id of ids) {
    const r = await publishQuestion(id);
    if (r.ok) ok++;
    else failed.push(`${id.slice(0, 8)}: ${r.message}`);
  }
  revalidatePath("/admin/questions"); revalidatePath("/admin");
  const summary = `${ids.length}건 중 ${ok}건 공개, ${failed.length}건 실패`;
  return failed.length ? { error: `${summary} — ${failed.join(" / ")}`, message: undefined } : { message: summary };
}
