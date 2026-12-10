import { ImageResponse } from "next/og";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { getQuestionBySlug } from "@/lib/questions/queries";
import { getCurrentAggregate } from "@/lib/scoring";
import { CATEGORY_LABELS } from "@/db/schema";
import { SITE_NAME, truncateTitle } from "@/lib/seo";

export const alt = `${SITE_NAME} 질문 공유 이미지`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const dynamic = "force-dynamic";

/** 한글 글리프가 있는 시스템 폰트 후보 (저장소에 폰트 추가 금지 → 시스템 경로 탐색). 먼저 있는 것을 사용 */
const FONT_CANDIDATES = [
  process.env.OG_FONT_PATH,
  "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc",
  "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
  "/usr/share/fonts/truetype/nanum/NanumGothicBold.ttf",
  "/usr/share/fonts/truetype/nanum/NanumGothic.ttf",
  "/usr/share/fonts/opentype/unifont/unifont.otf",
  "/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc",
];

let fontPromise: Promise<ArrayBuffer | null> | null = null;
function loadKoreanFont(): Promise<ArrayBuffer | null> {
  fontPromise ??= (async () => {
    for (const p of FONT_CANDIDATES) {
      if (!p || !existsSync(p)) continue;
      try {
        const buf = await readFile(p);
        return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
      } catch { /* 다음 후보 */ }
    }
    return null;
  })();
  return fontPromise;
}

const pct = (p: number | null | undefined) => (p == null ? "–" : `${Math.round(p * 100)}%`);

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [q, font] = await Promise.all([getQuestionBySlug(slug), loadKoreanFont()]);
  const agg = q ? await getCurrentAggregate(q.id) : null;
  const resolved = !!q && q.status === "resolved" && q.outcome != null;
  const fonts = font ? [{ name: "KR", data: font, weight: 400 as const, style: "normal" as const }] : [];

  return new ImageResponse(
    (
      <div style={{
        width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between",
        background: "#0f172a", color: "#f8fafc", padding: 64, fontFamily: font ? "KR" : "sans-serif",
      }}>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <div style={{ display: "flex", fontSize: 28, color: "#93c5fd", border: "2px solid #93c5fd", borderRadius: 999, padding: "6px 20px" }}>
              {q ? CATEGORY_LABELS[q.category] : SITE_NAME}
            </div>
            {resolved && (
              <div style={{
                display: "flex", fontSize: 28, fontWeight: 700, borderRadius: 999, padding: "8px 22px",
                background: q!.outcome ? "#16a34a" : "#dc2626", color: "#fff",
              }}>
                {`결과: ${q!.outcome ? "YES" : "NO"}`}
              </div>
            )}
          </div>
          <div style={{ display: "flex", marginTop: 32, fontSize: 54, lineHeight: 1.3, fontWeight: 700 }}>
            {truncateTitle(q?.title ?? "질문을 찾을 수 없습니다", 52)}
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "flex-end", gap: 72 }}>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", fontSize: 28, color: "#94a3b8" }}>평균 예측</div>
            <div style={{ display: "flex", fontSize: 150, fontWeight: 800, lineHeight: 1, color: "#60a5fa" }}>{pct(agg?.mean)}</div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", paddingBottom: 8 }}>
            <div style={{ display: "flex", fontSize: 28, color: "#94a3b8" }}>정예 예측</div>
            <div style={{ display: "flex", fontSize: 64, fontWeight: 700, color: "#fbbf24" }}>{pct(agg?.elite)}</div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", paddingBottom: 8 }}>
            <div style={{ display: "flex", fontSize: 28, color: "#94a3b8" }}>예측자</div>
            <div style={{ display: "flex", fontSize: 64, fontWeight: 700 }}>{`${agg?.forecasterCount ?? 0}명`}</div>
          </div>
        </div>

        <div style={{ display: "flex", fontSize: 28, color: "#94a3b8" }}>{SITE_NAME}</div>
      </div>
    ),
    { ...size, fonts },
  );
}
