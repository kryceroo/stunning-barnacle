/** Authorization 헤더에서 Bearer 토큰 추출 — 순수 함수. 형식이 틀리면 null */
export function parseBearer(header: string | null | undefined): string | null {
  if (!header) return null;
  const m = /^Bearer[ \t]+(\S+)[ \t]*$/i.exec(header.trim());
  if (!m) return null;
  // 비정상적으로 긴 값은 검증 대상으로 삼지 않는다
  return m[1].length <= 256 ? m[1] : null;
}
