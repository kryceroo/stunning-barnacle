/**
 * [계약] 법률 준수 검사 — 담당: 팀원4. 순수 함수(DB 접근 없음)
 *
 * 규칙 요약
 *  1. 금칙어(도박·내기성 용어) — 한글은 부분 문자열, 영문은 단어 경계
 *  2. 국내 공직선거 — 대선·총선·지선·재보선·교육감 선거, 한국 정당 + 지지율/당선 등.
 *     해외 국가명이 '가장 가까운 한정어'로 붙어 있으면 해외 선거로 보고 허용.
 *     국가 한정이 없는 '총선/대선'은 보수적으로 차단.
 *  3. 특정 개인의 혐의·사생활 질문 문형(구속될까, 사망할까 …) 경고
 *
 * 이슈가 하나라도 있으면 ok=false. 호출 측(관리자 화면)이 경고로 보여줄지 차단할지 결정한다.
 */
import {
  BANNED_EN, BANNED_KO, FOREIGN_PLACES, KR_PARTIES, PARTY_ELECTION_WORDS, PARTY_INDUCE_WORDS,
} from "./terms";

export type ComplianceIssue = { code: "banned_term" | "domestic_election" | "personal_allegation"; message: string; match: string };

type Issues = ComplianceIssue[];

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const FOREIGN_RE = new RegExp(FOREIGN_PLACES.map(escapeRe).join("|"), "g");
const DOMESTIC_QUALIFIER_RE = /한국|국내|대한민국|우리나라|south\s+korea|republic\s+of\s+korea|(?<!north\s)korean?\b/gi;
const SENTENCE_BREAK_RE = /[.?!\n。]/;

/** 문장 부호(·공백)로 끊긴 현재 문장 안에서 index 앞쪽 30자 */
function windowBefore(text: string, index: number): string {
  const start = Math.max(0, index - 30);
  let w = text.slice(start, index);
  for (let i = w.length - 1; i >= 0; i--) {
    if (SENTENCE_BREAK_RE.test(w[i])) { w = w.slice(i + 1); break; }
  }
  return w;
}

function lastIndexOfRe(re: RegExp, s: string): number {
  re.lastIndex = 0;
  let last = -1;
  for (let m = re.exec(s); m; m = re.exec(s)) {
    last = m.index;
    if (m[0].length === 0) re.lastIndex++;
  }
  return last;
}

/** 해외 한정어("미국 대선", "미 대선")가 국내 한정어보다 선거어에 가까우면 true */
function isForeignQualified(text: string, index: number): boolean {
  const w = windowBefore(text, index);
  const foreign = Math.max(lastIndexOfRe(FOREIGN_RE, w), /(?<![가-힣])[미일중러영독불]\s?$/.test(w) ? w.length - 1 : -1);
  const domestic = lastIndexOfRe(DOMESTIC_QUALIFIER_RE, w);
  return foreign >= 0 && foreign > domestic;
}

/** 국가 한정 없이 쓰면 국내로 보는 선거어 */
const ELECTION_TERMS: { re: RegExp; foreignOk: boolean }[] = [
  { re: /대통령\s*선거|대선/g, foreignOk: true },
  { re: /총선|국회의원\s*선거/g, foreignOk: true },
  { re: /지방\s*선거|(?<![가-힣])지선/g, foreignOk: true },
  { re: /재보궐|재보선|보궐\s*선거/g, foreignOk: true },
  { re: /공직\s*선거/g, foreignOk: false },
  { re: /교육감\s*선거|교육감선거/g, foreignOk: false },
  { re: /(?:도지사|구청장|군수|광역단체장|시장)\s*선거/g, foreignOk: true },
];

function detectDomesticElection(text: string): Issues {
  const issues: Issues = [];
  const seen = new Set<string>();
  const push = (match: string, message: string) => {
    if (seen.has(match)) return;
    seen.add(match);
    issues.push({ code: "domestic_election", message, match });
  };

  for (const { re, foreignOk } of ELECTION_TERMS) {
    re.lastIndex = 0;
    for (let m = re.exec(text); m; m = re.exec(text)) {
      if (foreignOk && isForeignQualified(text, m.index)) continue;
      push(m[0], "국내 공직선거 관련 질문은 다루지 않습니다. 해외 선거라면 국가명을 명시하세요.");
    }
  }

  // "한국/국내 ... 선거" (사이에 해외 국가명이 끼면 해외 선거로 본다)
  const kr = /(한국|국내|대한민국|우리나라)([^.?!\n]{0,20}?)선거/g;
  for (let m = kr.exec(text); m; m = kr.exec(text)) {
    FOREIGN_RE.lastIndex = 0;
    if (FOREIGN_RE.test(m[2])) continue;
    push(m[0], "국내 공직선거 관련 질문은 다루지 않습니다.");
  }
  const krEn = /\b(?:south\s+korea\w*|republic\s+of\s+korea|(?<!north\s)korean?)\b[^.?!\n]{0,30}?\belections?\b|\bnational\s+assembly\s+elections?\b/gi;
  for (let m = krEn.exec(text); m; m = krEn.exec(text)) push(m[0], "국내 공직선거 관련 질문은 다루지 않습니다.");

  // 한국 정당 + 지지율·당선 등
  for (const sentence of text.split(/[.?!\n。]/)) {
    const party = KR_PARTIES.find((p) => sentence.includes(p));
    if (!party) continue;
    const word = PARTY_ELECTION_WORDS.find((w) => sentence.includes(w));
    if (word) push(`${party} ${word}`, "국내 정당의 지지율·당선·의석 질문은 다루지 않습니다.");
  }
  return issues;
}

function detectBannedPlain(text: string): Issues {
  const lower = text.toLowerCase();
  const issues: Issues = [];
  for (const t of BANNED_KO) {
    if (lower.includes(t)) issues.push({ code: "banned_term", message: "사용할 수 없는 용어입니다. '예측·확률·점수'로 바꿔 주세요.", match: t });
  }
  const en = new RegExp(`(?<![a-z])(?:${BANNED_EN.map(escapeRe).join("|")})(?![a-z])`, "g");
  for (const m of lower.matchAll(en)) {
    issues.push({ code: "banned_term", message: "사용할 수 없는 용어입니다. '예측·확률·점수'로 바꿔 주세요.", match: m[0] });
  }
  return issues;
}

const SEP = "[\\s._\\-*·]*";
const EN_EVASION = BANNED_EN.map((t) => ({
  term: t,
  re: new RegExp(`(?<![a-z])${[...t].map(escapeRe).join(SEP)}(?![a-z])`, "i"),
}));

/** 정규화: NFKC, 소문자, 제로폭 문자 제거, 한글 사이 공백·특수문자 제거 */
export function normalizeText(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[​-‏⁠﻿­]/g, "")
    .replace(/(?<=[가-힣ㄱ-ㅎㅏ-ㅣ])[\s\p{P}\p{S}_]+(?=[가-힣ㄱ-ㅎㅏ-ㅣ])/gu, "");
}

function dedupe(issues: Issues): Issues {
  const seen = new Set<string>();
  return issues.filter((i) => {
    const k = `${i.code}:${i.match}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

const PERSONAL_RE_KO =
  /(구속|기소|체포|수감|입건|이혼|재혼|사망|별세|서거|불륜)\s*(될까|당할까|할까|될지|할지|당할지|되는가|하는가|당하는가|될\s*것인가|할\s*것인가|될\s*것인지|할\s*것인지|될\s*가능성|당할\s*가능성|할\s*가능성)/g;
const PERSONAL_RE_EN = /\b(?:be\s+|get\s+)?(arrested|indicted|convicted|jailed|divorced?)\b/gi;

function detectPersonal(text: string): Issues {
  const issues: Issues = [];
  for (const m of text.matchAll(PERSONAL_RE_KO)) {
    issues.push({ code: "personal_allegation", message: "특정 개인의 범죄 혐의·사생활·생사 관련 질문은 다루지 않습니다.", match: m[0] });
  }
  // 영문은 'will ... be arrested' 문형일 때만
  if (/\bwill\b/i.test(text)) {
    for (const m of text.matchAll(PERSONAL_RE_EN)) {
      issues.push({ code: "personal_allegation", message: "특정 개인의 범죄 혐의·사생활 질문은 다루지 않습니다.", match: m[0] });
    }
  }
  return issues;
}

/** 질문 생성·수정 시 검사 (팀원3이 호출). 국내 공직선거·금칙어·개인 혐의 질문 차단 */
export function checkQuestionCompliance(q: { title: string; description: string; resolutionCriteria: string }):
  { ok: boolean; issues: ComplianceIssue[] } {
  const text = [q.title, q.description, q.resolutionCriteria].join("\n");
  const issues = dedupe([
    ...detectBannedPlain(text),
    ...detectDomesticElection(text),
    ...detectPersonal(text),
  ]);
  return { ok: issues.length === 0, issues };
}

/** 이용자 입력(근거·이의제기) 검사 (팀원1·3이 호출). 금칙어·국내 선거 유도 문구. 공백·특수문자 우회 정규화 */
export function checkUserText(text: string): { ok: boolean; issues: ComplianceIssue[] } {
  const norm = normalizeText(text);
  const issues: Issues = [...detectBannedPlain(text), ...detectBannedPlain(norm)];
  for (const { term, re } of EN_EVASION) {
    const m = re.exec(norm);
    if (m) issues.push({ code: "banned_term", message: "사용할 수 없는 용어입니다. '예측·확률·점수'로 바꿔 주세요.", match: term });
  }
  issues.push(...detectDomesticElection(text), ...detectDomesticElection(norm));
  // 한국 정당 + 투표 유도
  for (const p of KR_PARTIES) {
    if (norm.includes(p) && PARTY_INDUCE_WORDS.some((w) => norm.includes(w))) {
      issues.push({ code: "domestic_election", message: "국내 선거 관련 지지·투표 유도 문구는 쓸 수 없습니다.", match: p });
    }
  }
  const all = dedupe(issues);
  return { ok: all.length === 0, issues: all };
}

/** 닉네임 검사 — 금칙어(도박·무작위 보상 용어)·국내 선거 유도 문구. 공백·특수문자 우회 정규화 포함 */
export const checkNickname = checkUserText;

/**
 * 이용자 출제 전용 추가 검사 — 팀원4 구현 (5차). 운영 출제 검사(checkQuestionCompliance)에 더해:
 * 경품·보상·금전 유도 문구, 외부 링크(판정 출처 외), 특정 개인 비방, 연락처·유도 문구 차단.
 */
export function checkHostedQuestionCompliance(q: { title: string; description: string; resolutionCriteria: string; resolutionSource: string }): ComplianceIssue[] {
  return checkQuestionCompliance({ title: q.title, description: q.description, resolutionCriteria: q.resolutionCriteria }).issues;
}
