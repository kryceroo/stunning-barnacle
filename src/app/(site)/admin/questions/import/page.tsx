import Link from "next/link";
import { requireAdmin } from "@/lib/auth/session";
import { ImportClient } from "./ImportClient";

export const metadata = { title: "질문 일괄 입력" };

export default async function ImportPage() {
  await requireAdmin();
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">질문 일괄 입력</h1>
        <Link href="/admin/questions" className="text-sm underline">질문 목록</Link>
      </div>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        CSV 로 최대 100개의 질문을 초안으로 한 번에 만듭니다. 한 행이라도 오류가 있으면 아무것도 만들지 않습니다.
        날짜는 한국 시간(KST) &quot;YYYY-MM-DD HH:mm&quot; 형식이며, 분야는 키(us_china 등) 또는 한글 이름을 쓸 수 있습니다.
      </p>
      <ImportClient />
    </div>
  );
}
