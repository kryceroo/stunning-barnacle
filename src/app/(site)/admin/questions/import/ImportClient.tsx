"use client";
import { useState, useTransition } from "react";
import { btn, btnGhost } from "../../_components/ActionForm";
import { inputCls, tdCls, thCls } from "../../_components/ui";
import { createImportAction, validateImportAction, type ImportState } from "./actions";

const SAMPLE = [
  "title,category,description,resolution_criteria,resolution_source,open_at,close_at,resolve_by",
  '"연준은 2027-03-31까지 기준금리를 인하할까?",rates_tariffs,"FOMC 결정 관련 질문","연준이 2027-03-31까지 공식 발표로 기준금리를 인하하면 YES, 동결·인상이면 NO 로 판정한다.","연준 공식 보도자료","2027-01-05 09:00","2027-03-30 23:00","2027-04-02 12:00"',
  '"미·중 정상회담이 2027-06-30까지 개최될까?",미·중 관계,,"2027-06-30까지 미국과 중국 정상이 직접 만나 양국 정부가 공식 확인하면 YES, 아니면 NO 로 판정한다.","양국 정부 발표, 로이터 보도","2027-01-05 09:00","2027-06-29 23:00","2027-07-03 12:00"',
].join("\n");

export function ImportClient() {
  const [csv, setCsv] = useState("");
  const [state, setState] = useState<ImportState | null>(null);
  const [pending, start] = useTransition();

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setCsv(await f.text());
    setState(null);
  };
  const downloadSample = () => {
    const url = URL.createObjectURL(new Blob(["﻿" + SAMPLE + "\n"], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url; a.download = "questions-sample.csv"; a.click();
    URL.revokeObjectURL(url);
  };
  const validate = () => start(async () => setState(await validateImportAction(csv)));
  const create = () => start(async () => {
    const r = await createImportAction(csv); // 성공하면 서버에서 redirect
    if (r) setState(r);
  });

  const okCount = state?.results.filter((r) => r.ok).length ?? 0;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className="flex items-center gap-2">CSV 파일
          <input type="file" accept=".csv,text/csv" onChange={(e) => onFile(e.target.files?.[0])} /></label>
        <button type="button" onClick={downloadSample} className="underline">샘플 CSV 내려받기</button>
      </div>
      <textarea className={`${inputCls} font-mono`} rows={12} value={csv} placeholder="CSV 를 붙여넣거나 파일을 올리세요"
        onChange={(e) => { setCsv(e.target.value); setState(null); }} aria-label="CSV 내용" />
      <div className="flex gap-2">
        <button type="button" className={btnGhost} disabled={pending || !csv.trim()} onClick={validate}>{pending ? "처리 중…" : "검증"}</button>
        {state?.allOk && (
          <button type="button" className={btn} disabled={pending}
            onClick={() => { if (window.confirm(`${state.results.length}개 질문을 초안으로 생성합니다.`)) create(); }}>초안으로 일괄 생성</button>
        )}
      </div>
      {state?.error && <p className="text-sm text-red-600" role="alert">{state.error}</p>}
      {state && state.parseErrors.length > 0 && (
        <ul className="list-disc pl-5 text-sm text-red-600">
          {state.parseErrors.map((e, i) => <li key={i}>{e.row > 0 ? `${e.row}행: ` : ""}{e.message}</li>)}
        </ul>
      )}
      {state && state.results.length > 0 && (
        <>
          <p className="text-sm">통과 {okCount} / 전체 {state.results.length}{state.allOk ? " — 모두 통과했습니다" : " — 오류를 고친 뒤 다시 검증하세요"}</p>
          <div className="overflow-x-auto"><table className="w-full min-w-[40rem] text-sm">
            <thead className="border-b border-zinc-200 dark:border-zinc-800"><tr>
              <th className={thCls}>행</th><th className={thCls}>제목</th><th className={thCls}>결과</th><th className={thCls}>내용</th></tr></thead>
            <tbody>
              {state.results.map((r) => (
                <tr key={r.row} className="border-b border-zinc-100 align-top dark:border-zinc-900">
                  <td className={tdCls}>{r.row}</td>
                  <td className={tdCls}>{state.titles[r.row - 1]}</td>
                  <td className={tdCls}>{r.ok ? (r.warnings.length ? "경고" : "통과") : "오류"}</td>
                  <td className={tdCls}>
                    {r.ok
                      ? r.warnings.map((w, i) => <p key={i} className="text-amber-700 dark:text-amber-400">{w}</p>)
                      : r.errors.map((w, i) => <p key={i} className="text-red-600">{w}</p>)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </>
      )}
    </div>
  );
}
