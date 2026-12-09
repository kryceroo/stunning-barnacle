import { errorResponse, optionsResponse, parseDateParam, V1_BASE_HEADERS, withApiKey } from "../_lib/auth";
import { exportHeaderLine, exportRowToCsv } from "../_lib/csv";
import { streamResolvedExportRows } from "../_lib/data";

export function OPTIONS() { return optionsResponse(); }

/**
 * GET /api/v1/export.csv?status=resolved&from=&to=
 * 판정 완료 질문 일괄. from/to 는 resolved_at 기준. 청크 단위 스트리밍, 최대 20,000행.
 * 첫 바이트는 UTF-8 BOM (엑셀 한글 호환).
 */
export const GET = withApiKey(async (_req, { url }) => {
  const sp = url.searchParams;
  const status = sp.get("status") ?? "resolved";
  if (status !== "resolved") return errorResponse(400, "invalid_parameter", "status 는 resolved 만 지원합니다.");
  const from = parseDateParam(sp.get("from"));
  const to = parseDateParam(sp.get("to"));
  if (from === null || to === null) return errorResponse(400, "invalid_parameter", "from/to 는 ISO 8601 형식이어야 합니다.");

  const encoder = new TextEncoder();
  const chunks = streamResolvedExportRows({ from, to });
  const body = new ReadableStream<Uint8Array>({
    async start(controller) { controller.enqueue(encoder.encode("﻿" + exportHeaderLine())); },
    async pull(controller) {
      try {
        const next = await chunks.next();
        if (next.done) { controller.close(); return; }
        controller.enqueue(encoder.encode(next.value.map(exportRowToCsv).join("")));
      } catch (e) {
        console.error("[v1/export] stream error", e);
        controller.error(e);
      }
    },
    async cancel() { await chunks.return(undefined); },
  });
  return new Response(body, {
    headers: {
      ...V1_BASE_HEADERS,
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="forecast-resolved-export.csv"',
    },
  });
});
