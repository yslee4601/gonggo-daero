/**
 * 공고 글에서 회사 찾기. AI를 쓰지 않고 이름을 글자로 맞춰 본다.
 *
 * - 공고 글과 회사 이름을 모두 NFKC로 바꾸고 소문자로 맞춘 뒤 비교한다 (㈜ = (주), FADU = fadu).
 *   띄어쓰기는 지우지 않는다. '초음파 두께'를 '파두'로 읽지 않기 위해서다.
 * - 회사 이름과 별칭 가운데 두 글자 이상인 것만, 긴 이름부터 찾는다.
 * - 영어 글자·숫자로 시작하는 이름은 바로 앞이, 끝나는 이름은 바로 뒤가 영어 글자·숫자가 아닐 때만 맞는다
 *   (ALPHA 안의 PHA는 아니다). 'AB+C'처럼 문장부호가 든 이름과 'QR전자'처럼 한글이 섞인 이름도 같다.
 * - 한글로 시작하는 이름은 글자 그대로 찾는다. 다만 한글이 세 글자 이하면 바로 앞이 한글이 아니어야 한다
 *   ('초음파두께' 안의 '파두'는 아니다).
 * - 이름이 닮은 다른 회사(lookalikes)의 이름은 먼저 공백으로 지운 뒤 찾는다.
 *   앞뒤 글자는 지우기 전의 글에서 본다 (지운 자리를 띄어쓰기로 잘못 읽지 않게).
 */
import type { Company } from "@/types";

export interface CompanyMatch {
  company: Company;
  /** 맞은 이름. 회사 파일에 적힌 그대로다. */
  matchedName: string;
}

const ASCII_WORD_CHAR = /[a-z0-9]/i;
const HANGUL = /[가-힣]/;
const HANGUL_ALL = /[가-힣]/g;
/** 이 글자 수 이하인 한글 이름은 바로 앞이 한글이면 맞지 않는 것으로 본다. */
const SHORT_HANGUL_NAME = 3;

function normalize(text: string): string {
  return text.normalize("NFKC").toLowerCase();
}

/** text에서 needle이 나오는 곳을 모두 같은 개수의 공백으로 바꾼다. */
function blankOut(text: string, needle: string): string {
  if (needle === "") return text;
  let result = text;
  let from = result.indexOf(needle);
  while (from !== -1) {
    result = result.slice(0, from) + " ".repeat(needle.length) + result.slice(from + needle.length);
    from = result.indexOf(needle, from + needle.length);
  }
  return result;
}

/** needle이 text의 at 자리에서 시작할 때 이름으로 인정하는지 본다. text는 닮은 이름을 지우기 전의 글이다. */
function acceptsAt(text: string, needle: string, at: number): boolean {
  const before = text[at - 1] ?? "";
  const after = text[at + needle.length] ?? "";
  const first = needle[0];
  const last = needle[needle.length - 1];
  // 영어 글자·숫자로 시작하거나 끝나는 이름은, 그쪽이 영어 글자·숫자와 붙어 있으면 다른 낱말의 한 부분이다.
  if (ASCII_WORD_CHAR.test(first) && ASCII_WORD_CHAR.test(before)) return false;
  if (ASCII_WORD_CHAR.test(last) && ASCII_WORD_CHAR.test(after)) return false;
  // 한글로 시작하는 짧은 이름은 바로 앞이 한글이면 다른 낱말의 한 부분으로 본다.
  const hangulCount = needle.match(HANGUL_ALL)?.length ?? 0;
  if (HANGUL.test(first) && hangulCount <= SHORT_HANGUL_NAME && HANGUL.test(before)) return false;
  return true;
}

/**
 * searched(닮은 이름을 공백으로 지운 글)에서 이름이 나오는 자리를 찾고,
 * 그 자리의 앞뒤 글자는 original(지우기 전의 글)에서 본다. 두 글의 길이는 같다.
 */
function contains(searched: string, original: string, needle: string): boolean {
  for (let at = searched.indexOf(needle); at !== -1; at = searched.indexOf(needle, at + 1)) {
    if (acceptsAt(original, needle, at)) return true;
  }
  return false;
}

/** 이 회사를 찾을 때 쓸 이름들 (긴 것부터). needle은 비교용, name은 파일에 적힌 그대로. */
function namesOf(company: Company): { name: string; needle: string }[] {
  return [company.name, ...company.aliases]
    .map((name) => ({ name, needle: normalize(name.trim()) }))
    .filter((item) => item.needle.length >= 2)
    .sort((a, b) => b.needle.length - a.needle.length);
}

function findOne(text: string, company: Company): CompanyMatch | undefined {
  const names = namesOf(company);
  let searched = text;
  for (const lookalike of company.lookalikes) {
    const needle = normalize(lookalike.name.trim());
    // 닮은 회사 이름이 이 회사 이름 안에 들어 있으면(예: 이 회사 '예시텍', 닮은 회사 '예시')
    // 지우면 이 회사 이름까지 지워진다. 그 이름 안에서 이 회사 이름을 찾을 일도 없으니 지우지 않는다.
    if (names.some((item) => item.needle.includes(needle))) continue;
    searched = blankOut(searched, needle);
  }
  const found = names.find((item) => contains(searched, text, item.needle));
  return found && { company, matchedName: found.name };
}

/**
 * 공고 글에 이름이 나오는 회사를 회사 목록 순서대로 돌려준다. 회사마다 하나까지.
 * 여러 회사가 나오면 모두 돌려준다. 어느 회사로 볼지는 부르는 쪽이 정한다.
 */
export function findCompanies(text: string, companies: readonly Company[]): CompanyMatch[] {
  const normalized = normalize(text);
  const matches: CompanyMatch[] = [];
  for (const company of companies) {
    const match = findOne(normalized, company);
    if (match) matches.push(match);
  }
  return matches;
}
