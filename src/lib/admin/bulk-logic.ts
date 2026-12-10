/** 일괄 입력의 순수 로직 (DB 없음): CSV 파서, 행 검증, 템플릿 — 테스트 대상 */
import { CATEGORY_LABELS, type Category } from "@/db/schema";
import { checkQuestionCompliance } from "@/lib/compliance";
import { parseKstLocal } from "./datetime";
import { validateDates, validateQuestionFields } from "./questions-logic";

export type BulkRow = {
  title: string; category: Category; description?: string;
  resolutionCriteria: string; resolutionSource: string;
  /** KST "YYYY-MM-DD HH:mm" */
  openAt: string; closeAt: string; resolveBy: string;
};
export type BulkRowResult =
  | { row: number; ok: true; warnings: string[] }
  | { row: number; ok: false; errors: string[] };

export const MAX_BULK_ROWS = 100;
export const SIMILAR_WARN_SCORE = 0.7;

export const CSV_HEADER = "title,category,description,resolution_criteria,resolution_source,open_at,close_at,resolve_by";

const FIELD_BY_HEADER: Record<string, keyof BulkRow> = {
  title: "title", category: "category", description: "description",
  resolutioncriteria: "resolutionCriteria", resolutionsource: "resolutionSource",
  openat: "openAt", closeat: "closeAt", resolveby: "resolveBy",
};
const REQUIRED_FIELDS: (keyof BulkRow)[] = ["title", "category", "resolutionCriteria", "resolutionSource", "openAt", "closeAt", "resolveBy"];
const HEADER_NAME: Record<string, string> = {
  title: "title", category: "category", resolutionCriteria: "resolution_criteria", resolutionSource: "resolution_source",
  openAt: "open_at", closeAt: "close_at", resolveBy: "resolve_by",
};

/** RFC4180: 따옴표 안 쉼표·줄바꿈·이중따옴표. 완전히 빈 줄은 버린다 */
export function parseCsvRecords(input: string): string[][] {
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  const records: string[][] = [];
  let field = "", rec: string[] = [], inQ = false, touched = false;
  const endField = () => { rec.push(field); field = ""; };
  const endRecord = () => {
    endField();
    if (!(rec.length === 1 && rec[0].trim() === "" && !touched)) records.push(rec);
    rec = []; touched = false;
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else inQ = false;
      } else field += c;
      continue;
    }
    if (c === '"' && field === "") { inQ = true; touched = true; }
    else if (c === ",") { endField(); touched = true; }
    else if (c === "\r") { if (text[i + 1] === "\n") i++; endRecord(); }
    else if (c === "\n") endRecord();
    else { field += c; touched = true; }
  }
  if (inQ) throw new Error("따옴표가 닫히지 않았습니다");
  if (field !== "" || rec.length > 0 || touched) endRecord();
  return records;
}

const normHeader = (h: string) => h.trim().toLowerCase().replace(/[^a-z0-9]/g, "");

const LABEL_TO_KEY = new Map<string, Category>(
  (Object.keys(CATEGORY_LABELS) as Category[]).flatMap((k) => [[k, k], [CATEGORY_LABELS[k], k]] as [string, Category][]),
);
const normLabel = (s: string) => s.trim().replace(/\s+/g, "");
const LABEL_NORM = new Map<string, Category>([...LABEL_TO_KEY].map(([l, k]) => [normLabel(l).toLowerCase(), k]));

export function parseBulkCsv(text: string): { rows: BulkRow[]; errors: { row: number; message: string }[] } {
  const errors: { row: number; message: string }[] = [];
  let recs: string[][];
  try { recs = parseCsvRecords(text); } catch (e) {
    return { rows: [], errors: [{ row: 0, message: (e as Error).message }] };
  }
  if (recs.length === 0) return { rows: [], errors: [{ row: 0, message: "CSV 가 비어 있습니다" }] };
  const header = recs[0].map(normHeader);
  const colOf = new Map<keyof BulkRow, number>();
  header.forEach((h, i) => { const f = FIELD_BY_HEADER[h]; if (f && !colOf.has(f)) colOf.set(f, i); });
  const missing = REQUIRED_FIELDS.filter((f) => !colOf.has(f));
  if (missing.length) {
    return { rows: [], errors: [{ row: 0, message: `헤더에 필수 열이 없습니다: ${missing.map((f) => HEADER_NAME[f]).join(", ")}` }] };
  }
  const data = recs.slice(1);
  if (data.length === 0) return { rows: [], errors: [{ row: 0, message: "데이터 행이 없습니다" }] };
  if (data.length > MAX_BULK_ROWS) errors.push({ row: MAX_BULK_ROWS + 1, message: `한 번에 최대 ${MAX_BULK_ROWS}행까지 입력할 수 있습니다 (현재 ${data.length}행)` });

  const rows: BulkRow[] = [];
  data.slice(0, MAX_BULK_ROWS).forEach((cells, idx) => {
    const row = idx + 1;
    const get = (f: keyof BulkRow) => (cells[colOf.get(f)!] ?? "").trim();
    if (cells.length > header.length) { errors.push({ row, message: "열 개수가 헤더보다 많습니다 (쉼표가 들어간 값은 큰따옴표로 감싸세요)" }); return; }
    const rawCat = get("category");
    const cat = LABEL_NORM.get(normLabel(rawCat).toLowerCase());
    if (!cat) {
      errors.push({ row, message: `알 수 없는 분야입니다: "${rawCat}" (키 또는 한글 라벨: ${Object.values(CATEGORY_LABELS).join(", ")})` });
      return;
    }
    rows.push({
      title: get("title"), category: cat, description: get("description"),
      resolutionCriteria: get("resolutionCriteria"), resolutionSource: get("resolutionSource"),
      openAt: get("openAt"), closeAt: get("closeAt"), resolveBy: get("resolveBy"),
    });
  });
  return { rows, errors };
}

const normTitle = (t: string) => t.normalize("NFKC").toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, "");

/** 한 행의 DB 무관 검사(필드·날짜·준법). 오류 메시지 목록 */
export function validateRowLocal(r: BulkRow): string[] {
  const errs = validateQuestionFields({
    title: r.title, description: r.description ?? "", resolutionCriteria: r.resolutionCriteria, resolutionSource: r.resolutionSource,
  });
  const open = parseKstLocal(r.openAt), close = parseKstLocal(r.closeAt), resolve = parseKstLocal(r.resolveBy);
  if (!open) errs.push(`open_at 형식 오류 (YYYY-MM-DD HH:mm): "${r.openAt}"`);
  if (!close) errs.push(`close_at 형식 오류 (YYYY-MM-DD HH:mm): "${r.closeAt}"`);
  if (!resolve) errs.push(`resolve_by 형식 오류 (YYYY-MM-DD HH:mm): "${r.resolveBy}"`);
  if (open && close && resolve) {
    const de = validateDates({ openAt: open, closeAt: close, resolveBy: resolve });
    if (de) errs.push(de);
  }
  const c = checkQuestionCompliance({ title: r.title, description: r.description ?? "", resolutionCriteria: r.resolutionCriteria });
  if (!c.ok) errs.push(`준법 검사 실패: ${c.issues.map((i) => `${i.message} (“${i.match}”)`).join(" ")}`);
  return errs;
}

/** DB 없이 하는 검증: 행별 검사 + 같은 CSV 안 제목 중복 */
export function validateRowsLocal(rows: BulkRow[]): BulkRowResult[] {
  const seen = new Map<string, number>();
  return rows.map((r, i) => {
    const row = i + 1;
    const errors = validateRowLocal(r);
    const key = normTitle(r.title);
    if (key) {
      const first = seen.get(key);
      if (first !== undefined) errors.push(`${first}행과 제목이 중복됩니다`);
      else seen.set(key, row);
    }
    return errors.length ? { row, ok: false, errors } : { row, ok: true, warnings: [] };
  });
}

export function parseDates(r: BulkRow): { openAt: Date; closeAt: Date; resolveBy: Date } | null {
  const openAt = parseKstLocal(r.openAt), closeAt = parseKstLocal(r.closeAt), resolveBy = parseKstLocal(r.resolveBy);
  return openAt && closeAt && resolveBy ? { openAt, closeAt, resolveBy } : null;
}

export type QuestionTemplate = { key: string; label: string; titlePattern: string; criteriaPattern: string; sourceHint: string; category?: Category };

/** 자리표시자는 {빈칸 이름} 형태. 판정 기준 문장에도 같은 자리표시자를 쓴다 */
export const QUESTION_TEMPLATES: QuestionTemplate[] = [
  {
    key: "rate-decision", label: "금리 결정", category: "rates_tariffs",
    titlePattern: "{기관}은(는) {날짜}까지 기준금리를 {방향}할까?",
    criteriaPattern: "{기관}이(가) {날짜}까지 공식 발표를 통해 기준금리를 {방향}하기로 결정하면 YES, 동결하거나 반대 방향으로 결정하면 NO 로 판정한다.",
    sourceHint: "해당 중앙은행의 공식 보도자료·통화정책 결정문",
  },
  {
    key: "summit-held", label: "정상회담·협상 개최", category: "us_china",
    titlePattern: "{당사국 A}와(과) {당사국 B}의 {회담 종류}이(가) {날짜}까지 개최될까?",
    criteriaPattern: "{날짜}까지 {당사국 A}와(과) {당사국 B}의 {회담 종류}이(가) 실제로 열려 양측 또는 주최 측이 공식 확인하면 YES, 연기·취소되거나 열리지 않으면 NO 로 판정한다.",
    sourceHint: "양국 정부의 공식 발표, 로이터·AP·연합뉴스 보도",
  },
  {
    key: "sanction-tariff", label: "제재·관세 발표", category: "rates_tariffs",
    titlePattern: "{발표 주체}은(는) {날짜}까지 {대상}에 대한 {조치 종류}을(를) 공식 발표할까?",
    criteriaPattern: "{날짜}까지 {발표 주체}이(가) {대상}에 대한 {조치 종류}을(를) 공식 문서(관보·성명·보도자료)로 발표하면 YES 로 판정한다. 검토 중이라는 언급이나 보도만으로는 충족하지 않는다.",
    sourceHint: "발표 주체의 공식 사이트·관보, 주요 통신사 보도",
  },
  {
    key: "foreign-election", label: "해외 선거 결과 (국가 명시 필수)", category: "us_politics",
    titlePattern: "{국가}의 {선거 종류}에서 {후보 또는 정당}이(가) {결과 조건}할까?",
    criteriaPattern: "{국가}의 {선거 종류} 공식 개표 결과에서 {후보 또는 정당}이(가) {결과 조건}하면 YES, 그렇지 않으면 NO 로 판정한다. 반드시 {국가} 명을 구체적으로 적는다.",
    sourceHint: "해당 국가 선거관리기구의 공식 개표 결과",
  },
  {
    key: "threshold-cross", label: "지표·가격 임계값 돌파", category: "rates_tariffs",
    titlePattern: "{지표}이(가) {날짜}까지 {기준값}을(를) {방향} 돌파할까?",
    criteriaPattern: "{날짜}까지 {지표}의 공식 발표치 또는 종가가 한 번이라도 {기준값}을(를) {방향} 돌파하면 YES, 그렇지 않으면 NO 로 판정한다.",
    sourceHint: "지표 발표 기관 또는 거래소의 공식 데이터",
  },
];
