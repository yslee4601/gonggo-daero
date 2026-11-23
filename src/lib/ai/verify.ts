/**
 * 원문 일치 검사와 허용 값 검사 (기준 문서 5장 3·4단계).
 * AI가 뽑았다는 문장을 가린 원문에서 글자 그대로 찾고, 없으면 버린다.
 * 값은 정해진 목록 안의 것만 받는다. 판정은 하지 않는다 (src/engine이 한다).
 */
import { EMPLOYMENT_WORDS, formPosition, type EmploymentMark, type EmploymentValue } from "@/engine/employment";
import type { EntryMark, EntryValue } from "@/engine/entry";
import type { LocationMark } from "@/engine/location";
import { combinedBonusTerms, type PayMark, type PayUnit } from "@/engine/pay";
import { normalizeSido } from "@/engine/region";
import { CITY_NAMES, GENERAL_GU } from "./administrative-areas";
import { separateMonthlyBonus, bonusIncludedIn, amountSpansIn, isProbationSpan, statesFixedPay, unitWrittenAt, weeklyHoursIn } from "./money";

export type CandidateSource = "posting" | "comparison";

/** AI가 돌려준 신입 지원 가능 후보 하나 (검사 전) */
export interface EntryCandidate {
  source: CandidateSource;
  /** 기준 문서 4-2 A: 제목과 지원자격만 본다. 본문은 보지 않는다. */
  where: "제목" | "지원자격";
  text: string;
  value: EntryValue;
}

/** AI가 돌려준 근무지 후보 하나 (검사 전) */
export interface LocationCandidate {
  source: CandidateSource;
  where: "제목" | "근무지" | "본문";
  text: string;
  sido?: string;
  sigungu?: string;
  vague?: "본사" | "협의";
}

/** AI가 돌려준 보수 후보 하나 (검사 전). 빈 값은 ""(단위)와 0(금액·시간)으로 온다. */
export interface PayCandidate {
  source: CandidateSource;
  where: "제목" | "급여" | "근무시간" | "본문";
  text: string;
  unit: PayUnit | "";
  /** 원. 없으면 0 */
  amount: number;
  /** 없으면 0. 판정에는 쓰지 않는다 (코드가 문장에서 읽는다) */
  weeklyHours: number;
}

/** AI가 돌려준 고용형태·전환 후보 하나 (검사 전) */
export interface EmploymentCandidate {
  source: CandidateSource;
  where: "제목" | "고용형태" | "본문";
  text: string;
  value: EmploymentValue;
  conversion?: "기준있음" | "기준없음";
}

export type DropReason =
  /** 틀(객체, 글자 text)에 맞지 않는다 */
  | "bad-shape"
  /** 출처·위치·값이 허용 목록 밖이다 */
  | "bad-value"
  /** 공백을 빼고 두 글자가 안 된다 */
  | "too-short"
  /** 그 출처의 원문에 글자 그대로 없다 */
  | "not-in-posting"
  /**
   * 문장에 없는 값이다. 대개 문장은 남기고 그 값 하나만 지운다.
   * 고용형태의 value는 판정의 중심이라, 문장에 그 형태 말이 없으면 후보를 통째로 버린다.
   */
  | "value-not-in-text";

export interface Dropped {
  text: string;
  reason: DropReason;
  /** value-not-in-text일 때 문장에 없던 값 이름 */
  field?: "sido" | "sigungu" | "vague" | "value" | "conversion" | "amount" | "unit" | "weeklyHours";
}

export interface SourceTexts {
  /** 연락처를 가린 공고 본문 */
  posting: string;
  /** 연락처를 가린 두 번째 게시본 */
  comparison?: string;
}

export interface Verified<M> {
  marks: M[];
  dropped: Dropped[];
}

export const SOURCE_NAMES: Record<CandidateSource, string> = {
  posting: "공고 본문(붙여넣은 글)",
  comparison: "두 번째 게시본(붙여넣은 글)",
};

const SOURCES: readonly string[] = ["posting", "comparison"];
const ENTRY_WHERE: readonly string[] = ["제목", "지원자격"];
const ENTRY_VALUES: readonly string[] = ["신입가능", "경력만", "무관", "표기없음"];
const LOCATION_WHERE: readonly string[] = ["제목", "근무지", "본문"];
const VAGUE: readonly string[] = ["본사", "협의"];
const EMPLOYMENT_WHERE: readonly string[] = ["제목", "고용형태", "본문"];
const EMPLOYMENT_VALUES: readonly string[] = ["정규직", "계약직", "인턴", "비정규직", "무기계약직", "기타", "표기없음"];
/** AI가 답할 수 있는 전환 값. '없음'(전환이 없다고 적힌 문장)은 AI의 답이 아니라 코드가 문장에서 읽는다. */
const CONVERSIONS: readonly string[] = ["기준있음", "기준없음"];
const PAY_WHERE: readonly string[] = ["제목", "급여", "근무시간", "본문"];
const PAY_UNITS: readonly string[] = ["시급", "일급", "월급", "연봉"];

/** '전환' 바로 뒤에 오는, 전환이 없다는 말. '~하는 경우'처럼 조건을 다는 말은 넣지 않았다. */
const NO_CONVERSION_AFTER = new RegExp(
  "^형?\\s*(?:은|는|이|과|와|도|의|에)?\\s*(?:" +
    [
      "해당\\s*(?:사항\\s*)?(?:이\\s*)?없", // 해당없음, 해당 사항 없음
      "해당\\s*(?:되|하)지\\s*않", // 해당되지 않음
      "없(?:음|습니다|으며|다|고|는(?!\\s*경우))", // 없음, 없는 (없는 경우는 아님)
      "불가(?!\\s*(?:한\\s*경우|할\\s*경우|시|능?\\s*할\\s*수))", // 불가 (불가한 경우, 불가할 수 있음은 아님)
      "(?:되|하)지\\s*않(?:음|습니다|으며|는다|고|는(?!\\s*경우))", // 되지 않습니다
      "미해당",
      "대상\\s*(?:이\\s*)?아(?:님|닙니다|닌)", // 대상 아님
      "(?:예정|계획)\\s*(?:이|은)?\\s*없", // 계획 없음
      "가능성\\s*(?:이|은|도)?\\s*없", // 가능성 없음
      "무관",
      "아(?:님|닙니다|닌)", // 전환형이 아닌
    ].join("|") +
    ")",
);

/**
 * 전환되지 않는 경우를 좁히는 말. 예: '평가 70점 미만 시', '부적격자는', '탈락하면', 'C등급 이하인 경우', '미흡 시에 한해'.
 * 이런 말이 붙은 '전환 불가'는 '어떤 경우에는 전환되지 않는다'이지 '전환이 없다'가 아니다.
 * '미만'·'이하' 같은 말만으로는 조건이 아니다 ('계약기간 11개월 이하, 정규직 전환 없음'). '~ 시', '~ 경우', '~면', '~자는'처럼
 * 조건을 잇는 말이 있어야 한다.
 */
const CONDITION_WORDS = new RegExp(
  [
    // '이 사람은' 꼴: '불량자는', '부적합자는', '미달자', '충족하지 못한 자는', '해당자는'.
    // 뽑힌 사람 모두를 가리키는 말('합격자는', '근로자는', '참여자는')은 조건이 아니다.
    // 다만 그 말 앞에 '미'·'불'·'비'·'무'가 붙으면('불합격자는', '미응시자는', '미참여자는') 조건이다.
    "[가-힣](?<!(?<![미불비무])(?:합격|선발|참여|근로|채용|입사|지원|응시))자(?:는|은|에게는)(?=[\\s,()]|$)",
    "(?:미달|미만|이하|미흡|저조|부적격|탈락|불합격|미응시|미참여|불참)\\s*(?:인\\s*)?자(?:는|은|의|에게는)?(?=[\\s,()]|$)",
    "(?:한|인|된)\\s+자(?:는|은|의|에게는)?(?=[\\s,()]|$)",
    // '이 범위는' 꼴: 'C등급 이하는', '하위 10%는'
    "(?:이하|이상|미만|초과|%|퍼센트)\\s*(?:는|은)(?=[\\s,()]|$)",
    // '근무 태도가 나쁜 직원'은 전체 직원의 전환을 부정하지 않는다.
    "(?:근무|업무)\\s*태도가?\\s*(?:나쁜|불량한|미흡한)\\s*(?:직원|근로자)",
    // 조건을 잇는 말: '~ 경우', '~ 때', 띄어 쓴 '~ 시', '~면', '~에 한해'
    "(?:경우|때)(?:에는|에도|에|는|만)?(?=[\\s,()]|$)",
    "\\s시(?:에는|에|는)?(?=[\\s,()]|$)",
    "[가-힣]면(?=[\\s,()]|$)",
    "에\\s*한(?:해|하여|함|정)",
  ].join("|"),
);

/** 조건을 다는 말은 아니지만 '전환 없음'에 예외를 두는 말: '단, 평가 우수자는 제외' */
const EXCEPTION_WORDS = /단\s*,|다만|제외|예외/;

/** 낱말에 붙여 쓴 '시' ('미달시', '불량시', '판정시', '미이수시'). 뒤에 '에'·'에는'·'는'이 붙을 수 있다. */
const ATTACHED_TIME = /[가-힣]{2,}시(?:에는|에|는)?(?=[\s,()]|$)/g;
/** '시'로 끝나지만 '~할 때'라는 뜻이 아닌 낱말 */
const NOT_A_CONDITION: ReadonlySet<string> = new Set([
  "즉시", "수시", "상시", "임시", "당시", "동시", "일시", "다시", "역시", "혹시", "반드시",
  "도시", "표시", "게시", "명시", "제시", "무시", "전시", "감시",
  "서울시", "부산시", "대구시", "인천시", "광주시", "대전시", "울산시", "세종시",
]);

/**
 * 문장에 조건을 다는 말이나 예외를 두는 말이 있는지. 괄호 안의 글도 함께 본다.
 * 정해 둔 말(CONDITION_WORDS, EXCEPTION_WORDS)과, 다른 낱말에 붙여 쓴 '시'를 본다. 도시 이름('근무지 나주시')은 뺀다.
 */
function hasCondition(text: string): boolean {
  if (CONDITION_WORDS.test(text) || EXCEPTION_WORDS.test(text)) return true;
  for (const match of text.matchAll(ATTACHED_TIME)) {
    const bare = match[0].replace(/(?:에는|에|는)$/, "");
    if (NOT_A_CONDITION.has(bare) || /(?:특별|광역|자치)시$/.test(bare)) continue;
    if (CITY_NAMES.has(bare)) continue;
    return true;
  }
  return false;
}

/**
 * 문장이 정규직 전환이 없다고 적었는지.
 * - 문장에 나오는 '전환'마다 바로 뒤의 말이 모두 없다는 말이어야 한다. '전환 가능, 단 평가 미달 시 전환 불가'처럼
 *   하나라도 다르면 아니다. (실제 공고의 '정규직 전환 해당없음'을 AI가 '기준없음'이라고 답해, 이미 답이 있는 전환 기준을 물었다.)
 * - 문장 어디에든(괄호 안 포함) 조건을 다는 말이나 예외를 두는 말이 있으면 아니다. 그때는 AI가 답한 값을 그대로 둔다.
 *   앞뒤 마디와 괄호를 가려 읽는 방식은 검토 때마다 다른 문장 모양에서 틀렸다. 그래서 단순하게 했다:
 *   조건 말이 하나라도 있으면 '전환 없음'이라고 하지 않는다. 틀려도 "전환은 없다"는 틀린 안내가 아니라
 *   묻지 않아도 될 전환 기준 질문이 붙는 쪽으로 틀린다 ('계약직(1년, 필요시 연장) 정규직 전환 없음').
 */
function saysNoConversion(text: string): boolean {
  const afterEach = text.split("전환").slice(1);
  if (afterEach.length === 0 || hasCondition(text)) return false;
  return afterEach.every((after) => NO_CONVERSION_AFTER.test(after));
}

/**
 * 문장이 정규직 전환을 말하는지. 다른 형태로 바뀐다는 말만 있는 문장은 아니다 (정규직 전환과 다른 전환이다).
 * - '무기계약직 전환', '무기계약직으로 전환'
 * - '계약직으로 전환', '기간제로 전환', '기간제근로자로 전환' ('…으로'가 붙어 바뀐 뒤의 형태임이 분명할 때만.
 *   '계약직 전환 없음'의 계약직은 지금의 형태이고 정규직 전환을 말한다)
 */
function mentionsConversion(text: string): boolean {
  return text
    .replace(/\s/g, "")
    .replace(/무기계약직?(?:으로)?전환/g, "")
    .replace(/(?:계약직|기간제근로자|기간제)(?:으)?로전환/g, "")
    .includes("전환");
}

// 다른 설명이나 조건이 붙은 문장에는 적용하지 않는다.
const SIMPLE_CONVERSION = /^(?:(?:고용형태|근무형태|전환여부)[:：]?)?(?:계약직|기간제|체험형인턴|청년인턴|인턴)?[(（:：]?(?:정규직(?:으로|으로의)?)?전환(?:이|은)?(가능|해당없음|없음)[)）.]?$/;

/** 한 줄에서 하나의 입사 형태를 직접 명시한 경우. 우대 경력이나 전환 대상은 받지 않는다. */
const OTHER_FORM_LINE = /^(?:\[[^\]]+\]\s*)?(?:(?:고용|근무|채용)\s*형태\s*(?:[:：]|는|은)?\s*)?(공무직|파견직?|도급직?|용역직?|프리랜서|위촉직?|촉탁직?|아르바이트|알바|파트타임|시간제|단시간|일용직?)(?:\s*(?:채용|모집|입니다))?[.!]?$/;

function writtenOtherForm(checked: Checked, texts: SourceTexts): string | undefined {
  const lines = (texts[checked.source] ?? "").split(/\r?\n/).map(collapseSpace).filter((line) => line.includes(checked.text));
  // 괄호 안에서 소속이나 기간만 설명하면 입사 형태는 바뀌지 않는다.
  const detail = /\s*[(（]\s*(?:(?:파견|용역|도급|위탁)\s*(?:업체|회사)\s*소속|\d+\s*(?:개월|년))\s*[)）](?=\s*(?:채용|모집|입니다)?[.!]?$)/;
  const forms = new Set(lines.map((line) => OTHER_FORM_LINE.exec(line.replace(detail, ""))?.[1]));
  const [form] = forms;
  return forms.size === 1 && form && checked.text.includes(form) ? form : undefined;
}

function standaloneConversion(checked: Checked, texts: SourceTexts): string | undefined {
  const match = SIMPLE_CONVERSION.exec(checked.text.replace(/\s/g, ""));
  if (!match) return undefined;
  const lines = (texts[checked.source] ?? "").split(/\r?\n/).map(collapseSpace);
  const mentions = lines.filter((line) => line.includes(checked.text));
  return mentions.length > 0 && mentions.every((line) => line === checked.text) ? match[1] : undefined;
}

/** 나란히 적은 목록을 가르는 말 */
const LIST_SEPARATOR = /,|\/|\||·|ㆍ|및|또는|혹은/;
const CONTRACT_WORD = /계약직|기간제/;

/**
 * 인턴 문장 안의 '계약직'·'기간제'가 인턴을 설명하는 말인지.
 * 예: '체험형인턴 (기한의 정함이 있는 기간제근로자)', '청년인턴(계약직)', '계약직 인턴'.
 * '인턴, 계약직'처럼 두 형태를 나란히 적은 목록이면 아니다 (괄호 안의 말은 앞말의 설명으로 보고 뺀다).
 */
function describesIntern(text: string): boolean {
  if (!text.includes("인턴")) return false;
  const parts = text.replace(/\([^()]*\)|\[[^[\]]*\]/g, " ").split(LIST_SEPARATOR);
  const internOnly = parts.some((part) => part.includes("인턴") && !CONTRACT_WORD.test(part));
  const contractOnly = parts.some((part) => CONTRACT_WORD.test(part) && !part.includes("인턴"));
  return !(internOnly && contractOnly);
}


/** 연속된 공백(띄어쓰기·탭·줄바꿈)을 하나로 줄이고 앞뒤를 자른다. 그 밖에는 바꾸지 않는다. */
export function collapseSpace(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** 선택 값: 없거나 빈 글자면 undefined, 글자면 그대로, 그 밖이면 null(틀림) */
function optionalString(value: unknown): string | undefined | null {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") return null;
  return value.trim() === "" ? undefined : value.trim();
}

interface Checked {
  quote: string;
  item: Record<string, unknown>;
  source: CandidateSource;
  where: string;
  text: string;
}

/** 모든 조건에 같은 검사: 틀, 출처·위치 허용 목록, 길이, 원문 일치 */
function checkCommon(
  raw: unknown,
  allowedWhere: readonly string[],
  texts: SourceTexts,
  dropped: Dropped[],
): Checked | null {
  if (!isRecord(raw) || typeof raw.text !== "string") {
    dropped.push({ text: typeof raw === "string" ? raw : "", reason: "bad-shape" });
    return null;
  }
  const quote = raw.text.trim();
  const text = collapseSpace(quote);
  if (
    typeof raw.source !== "string" ||
    !SOURCES.includes(raw.source) ||
    typeof raw.where !== "string" ||
    !allowedWhere.includes(raw.where)
  ) {
    dropped.push({ text, reason: "bad-value" });
    return null;
  }
  if (text.replace(/\s/g, "").length < 2) {
    dropped.push({ text, reason: "too-short" });
    return null;
  }
  const source = raw.source as CandidateSource;
  if (!(texts[source] ?? "").includes(quote)) {
    dropped.push({ text, reason: "not-in-posting" });
    return null;
  }
  return { item: raw, source, where: raw.where, text, quote };
}

function markBase(checked: Checked, asOf: string) {
  return {
    where: checked.source === "comparison" ? `두 번째 게시본 ${checked.where}` : checked.where,
    text: checked.quote,
    sourceName: SOURCE_NAMES[checked.source],
    asOf,
  };
}

/** 신입 지원 가능 후보를 검사해 판정 재료로 바꾼다. */
export function verifyEntry(
  candidates: readonly unknown[],
  texts: SourceTexts,
  asOf: string,
): Verified<EntryMark> {
  const marks: EntryMark[] = [];
  const dropped: Dropped[] = [];
  for (const raw of candidates) {
    const checked = checkCommon(raw, ENTRY_WHERE, texts, dropped);
    if (!checked) continue;
    const value = checked.item.value;
    if (typeof value !== "string" || !ENTRY_VALUES.includes(value)) {
      dropped.push({ text: checked.text, reason: "bad-value" });
      continue;
    }
    // 상한만으로 최소 경력이나 무경력자의 지원 가능 여부를 알 수 없다.
    const upperBoundOnly = /^(?:[·•-]\s*)?(?:경력\s*[:：]?\s*)?(?:최대\s*)?\d+(?:\.\d+)?\s*(?:년|개월)\s*(?:이하|이내|미만|↓)[.!]?$/;
    const genericRequirement = /^(?:경력\s*[:：]\s*)?경력\s*요건\s*부합자$/;
    const inferred = upperBoundOnly.test(checked.text) || genericRequirement.test(checked.text);
    const mark = { ...markBase(checked, asOf), value: inferred ? "표기없음" as const : value as EntryValue };
    // OCR 표에서 AI가 값만 인용하면 같은 원문 행에 명시된 경력 항목명까지 보여 준다.
    if (value === "경력만" && checked.where === "지원자격" && /^\d+\s*년\s*(?:↑|이상)$/.test(checked.quote)) {
      const rows = (texts[checked.source] ?? "").split(/\r?\n/).filter((row) => row.includes(checked.quote));
      const row = rows.length === 1 ? rows[0].trim() : "";
      if (/^경력[\t :：]+(\d+\s*년\s*(?:↑|이상))$/.exec(row)?.[1] === checked.quote) mark.text = row;
    }
    marks.push(mark);
  }
  return { marks, dropped };
}

/**
 * '광주'만으로는 옛 광주광역시인지 통합특별시인지 알 수 없다 (기준 문서 4-2 B).
 * AI가 '광주'라고 줄여 답했는데 문장에는 더 긴 이름이 적혀 있으면, 적힌 이름을 쓴다. 긴 것부터 본다.
 */
const GWANGJU_NAMES = ["전남광주통합특별시", "전남광주특별시", "광주광역시", "광주특별시", "전남광주"];

function writtenSido(sido: string, text: string): string {
  if (sido !== "광주") return sido;
  return GWANGJU_NAMES.find((name) => text.includes(name)) ?? sido;
}

/**
 * AI가 '성남시'까지만 답했는데 문장에는 '성남시 수정구'라고 적혀 있으면 구까지 채운다 (Codex가 찾음. 11-22).
 * 구를 빼고 두면 공식 주소의 '성남시 분당구'와 같은 곳으로 읽혀, 다른 구인데도 ①이 나올 수 있다.
 * 시 이름 바로 뒤에 띄어쓰기만 두고 적힌 '○○구'만 읽는다. '성남시청', '성남시 연구단지'의 글자는 구가 아니다.
 */
function withWrittenGu(sigungu: string, text: string): string {
  if (!/^[가-힣]+시$/.test(sigungu) || normalizeSido(sigungu) !== undefined) return sigungu;
  const at = text.indexOf(sigungu);
  if (at === -1) return sigungu;
  const gu = /^\s+([가-힣]{1,4}구)(?=청|[^가-힣]|$)/.exec(text.slice(at + sigungu.length))?.[1];
  // '구'로 끝난다고 구 이름은 아니다 ('성남시 연구 센터', '수원시 지구 단위'). 그 시에 있는 구 이름일 때만 채운다.
  return gu !== undefined && GENERAL_GU[sigungu]?.includes(gu) ? `${sigungu} ${gu}` : sigungu;
}

/**
 * 근무지 후보를 검사해 판정 재료로 바꾼다.
 * 시·도, 시·군·구, 막연한 표기는 그 문장에 적혀 있어야 한다. 없으면 그 값만 지우고 문장은 남기며,
 * 지운 값은 dropped에 'value-not-in-text'로 적는다.
 * 주의: 엔진은 값이 하나도 없는 문장을 판정에서 빼고 본다 (읽지 못한 문장으로 세지 않는다).
 * 그래서 judge-posting.ts는 값을 지운 문장이 하나라도 있으면 엔진을 부르지 않고 ④로 둔다.
 */
export function verifyLocation(
  candidates: readonly unknown[],
  texts: SourceTexts,
  asOf: string,
): Verified<LocationMark> {
  const marks: LocationMark[] = [];
  const dropped: Dropped[] = [];
  for (const raw of candidates) {
    const checked = checkCommon(raw, LOCATION_WHERE, texts, dropped);
    if (!checked) continue;
    const sido = optionalString(checked.item.sido);
    const sigungu = optionalString(checked.item.sigungu);
    const vague = optionalString(checked.item.vague);
    if (sido === null || sigungu === null || vague === null) {
      dropped.push({ text: checked.text, reason: "bad-value" });
      continue;
    }
    if (vague !== undefined && !VAGUE.includes(vague)) {
      dropped.push({ text: checked.text, reason: "bad-value" });
      continue;
    }

    const mark: LocationMark = markBase(checked, asOf);
    const removed = (field: "sido" | "sigungu" | "vague") =>
      dropped.push({ text: checked.text, reason: "value-not-in-text", field });

    if (sido !== undefined) {
      if (checked.text.includes(sido)) mark.sido = writtenSido(sido, checked.text);
      else removed("sido");
    }
    if (sigungu !== undefined) {
      const tokens = sigungu.split(/\s+/);
      if (tokens.every((token) => checked.text.includes(token))) {
        mark.sigungu = withWrittenGu(collapseSpace(sigungu), checked.text);
      }
      else removed("sigungu");
    }
    if (vague !== undefined) {
      if (checked.text.includes(vague)) mark.vague = vague as "본사" | "협의";
      else removed("vague");
    }
    // 지역과 '본사'·'협의'를 한 문장에 적었으면 같은 문장을 두 표기로 나눈다.
    // 엔진은 지역이 있는 표기의 vague를 보지 않고, '지역 + 본사/협의' 규칙(기준 문서 4-2 B)을
    // 따로 온 '본사'·'협의' 표기로만 적용하기 때문이다. 근거 중복은 judge-posting.ts가 지운다.
    if ((mark.sido !== undefined || mark.sigungu !== undefined) && mark.vague !== undefined) {
      const regionOnly: LocationMark = { ...mark };
      delete regionOnly.vague;
      marks.push(regionOnly, { ...markBase(checked, asOf), vague: mark.vague });
      continue;
    }
    marks.push(mark);
  }
  return { marks, dropped };
}

/**
 * 인턴 문장 안의 '계약직'·'기간제'를 따로 된 고용형태로 세지 않는다.
 * 같은 문장을 AI가 인턴과 계약직으로 나눠 답했으면 계약직 쪽을 버리고,
 * 계약직이라고만 답했으면 문장에 적힌 대로 인턴으로 고친다.
 */
function withoutInternDescriptions(marks: EmploymentMark[], dropped: Dropped[]): EmploymentMark[] {
  const sameSentence = (a: EmploymentMark, b: EmploymentMark) =>
    a.sourceName === b.sourceName && a.text === b.text;
  const result: EmploymentMark[] = [];
  for (const mark of marks) {
    if (mark.value !== "계약직" || !describesIntern(mark.text)) {
      result.push(mark);
      continue;
    }
    if (marks.some((other) => other.value === "인턴" && sameSentence(other, mark))) {
      dropped.push({ text: mark.text, reason: "value-not-in-text", field: "value" });
    } else {
      result.push({ ...mark, value: "인턴" });
    }
  }
  return result;
}

/**
 * 문장이 그 형태를 지금의 고용형태로 적고 있는지 본다.
 * '정규직 전환'의 '정규직'은 전환한 뒤의 형태라서, 정규직 말이 그것뿐이면 정규직 표기로 보지 않는다
 * (예: '계약직(정규직 전환 가능)'을 AI가 정규직이라고 답한 경우).
 */
function statesForm(value: EmploymentValue, text: string): boolean {
  return !EMPLOYMENT_WORDS[value] || Number.isFinite(formPosition(value, text));
}

/** '무기계약직'과 한 문장에 함께 적혀도 같은 자리를 달리 부른 말로 보는 것 (예: '공무직(무기계약직)') */
const SAME_AS_INDEFINITE: readonly string[] = ["무기계약", "공무직"];

/**
 * 문장이 '무기계약직'을 지금의 고용형태로 적었으면, AI가 '기타'라고 답한 것도 문장에 적힌 대로 '무기계약직'으로 받는다.
 * (AI가 어느 값으로 답하든 '무기계약직'과 '비정규직'을 같은 규칙으로 견주려고 코드가 문장의 말을 읽는다.)
 * '무기계약직, 파견'처럼 다른 형태가 함께 적힌 문장의 '기타'는 그대로 둔다. 그래야 목록으로 읽힌다.
 */
function asWrittenIndefinite(mark: EmploymentMark): EmploymentMark {
  if (mark.value !== "기타" || !statesForm("무기계약직", mark.text)) return mark;
  const compact = mark.text.replace(/\s/g, "");
  const otherForms = (EMPLOYMENT_WORDS.기타 ?? []).filter((word) => !SAME_AS_INDEFINITE.includes(word));
  return otherForms.some((word) => compact.includes(word)) ? mark : { ...mark, value: "무기계약직" };
}

/**
 * 같은 문장을 같은 형태로 두 번 옮긴 표기는 하나만 남긴다. 이유에 같은 말이 두 번 나오지 않게 한다.
 * 전환 값만 다르게 두 번 옮긴 것도 하나로 본다.
 * (실제 호출에서 AI가 '공무직(무기계약직)' 한 줄을 '기타'와 '무기계약직'으로 나눠 답했고, 둘 다 무기계약직으로 읽혔다.)
 * 형태가 다르면 남긴다. 한 문장에 형태가 여러 가지 적힌 목록은 엔진이 알아봐야 한다.
 */
function withoutRepeatedMarks(marks: EmploymentMark[]): EmploymentMark[] {
  const kept = new Map<string, EmploymentMark>();
  const result: EmploymentMark[] = [];
  for (const mark of marks) {
    const key = JSON.stringify([mark.sourceName, mark.where, mark.text, mark.value]);
    const first = kept.get(key);
    if (!first) {
      const copy = { ...mark };
      kept.set(key, copy);
      result.push(copy);
    } else if (first.conversion === undefined && mark.conversion !== undefined) {
      // 같은 표기를 전환 값만 다르게 또 옮긴 것이다. 앞의 것에 전환 값이 없으면 뒤의 값을 쓴다.
      first.conversion = mark.conversion;
    } else if (mark.conversion !== undefined && first.conversion !== mark.conversion) {
      // 같은 원문을 두고 답이 갈리면 기준이 확인됐다고 단정하지 않고 질문한다.
      first.conversion = "기준없음";
    }
  }
  return result;
}

/**
 * 고용형태·전환 후보를 검사해 판정 재료로 바꾼다.
 * - 형태(value)는 허용 목록 안이어야 하고, 그 형태를 가리키는 말이 문장에 있어야 한다 ('표기없음'만 예외).
 *   없으면 후보를 버린다 ('value-not-in-text', field "value").
 * - 전환 표시(conversion)는 문장에 '전환'이 있어야 한다. 없으면 그 값만 지우고 문장은 남긴다.
 */
export function verifyEmployment(
  candidates: readonly unknown[],
  texts: SourceTexts,
  asOf: string,
): Verified<EmploymentMark> {
  const marks: EmploymentMark[] = [];
  const dropped: Dropped[] = [];
  for (const raw of candidates) {
    const checked = checkCommon(raw, EMPLOYMENT_WHERE, texts, dropped);
    if (!checked) continue;
    const value = checked.item.value;
    const conversion = optionalString(checked.item.conversion);
    if (
      typeof value !== "string" ||
      !EMPLOYMENT_VALUES.includes(value) ||
      conversion === null ||
      (conversion !== undefined && !CONVERSIONS.includes(conversion))
    ) {
      dropped.push({ text: checked.text, reason: "bad-value" });
      continue;
    }
    if (!statesForm(value as EmploymentValue, checked.text)) {
      dropped.push({ text: checked.text, reason: "value-not-in-text", field: "value" });
      continue;
    }
    const mark: EmploymentMark = { ...markBase(checked, asOf), value: value as EmploymentValue };
    if (mark.value === "기타") {
      const form = writtenOtherForm(checked, texts);
      if (form) mark.otherForm = form;
    }
    // '무기계약직 전환'만 말하는 문장은 정규직 전환을 말하지 않는다. 전환 값을 붙이지 않는다.
    const aboutConversion = mentionsConversion(checked.text);
    const plainConversion = conversion === "기준있음" ? standaloneConversion(checked, texts) : undefined;
    if (plainConversion) {
      mark.conversion = plainConversion === "가능" ? "기준없음" : "없음";
    } else if (aboutConversion && conversion !== "기준있음" && saysNoConversion(checked.text)) {
      // 전환이 없다고 적힌 문장은 코드가 읽는다 (AI는 이런 문장을 '기준없음'이나 빈 값으로 답한다).
      // AI가 '기준있음'이라고 답했으면 덮지 않는다. 조건이 붙은 '전환 불가'를 코드의 낱말 목록이 놓쳤을 수 있다.
      // 두 쪽이 다르게 읽으면 "전환은 없다"고 하지 않는다.
      mark.conversion = "없음";
    } else if (conversion !== undefined) {
      if (aboutConversion) mark.conversion = conversion as "기준있음" | "기준없음";
      else dropped.push({ text: checked.text, reason: "value-not-in-text", field: "conversion" });
    }
    marks.push(asWrittenIndefinite(mark));
  }
  return { marks: withoutRepeatedMarks(withoutInternDescriptions(withListedForms(marks, texts), dropped)), dropped };
}

/**
 * 마디에 이런 말이 있으면 그 마디의 형태 말은 지금 뽑는 자리의 형태가 아니다
 * ('인턴 경험자 우대', '정규직과 동일한 복지', '계약직 근무 경력 인정').
 * '전환'이 든 마디의 형태는 바뀐 뒤의 형태다 ('인턴, 계약직으로 전환 가능'의 계약직. Codex가 찾음).
 */
const NOT_THIS_POSITION = /우대|경험|경력|출신|수료|이력|가점|선호|우선|동일|대우|수준|전환/;

/** '계약직 아님'처럼 해당 형태를 직접 부정한 경우. 다른 조건을 제외한다는 말은 남긴다. */
const NEGATED_FORM = /(?:정규직|정직원|계약직|무기계약|기간제(?:근로자)?|인턴)(?:은|는|이|가)?\s*(?:아님|아닙니다|아니[며라고]|제외)/;

/** 코드가 문장에서 직접 읽는 형태 (가리키는 말이 정해져 있는 것) */
const READABLE_FORMS: readonly EmploymentValue[] = ["정규직", "무기계약직", "인턴", "계약직", "비정규직"];

/** 표의 여러 칸을 인용한 경우, 형태 목록은 머리글로 확인한 고용형태 열에서만 읽는다. */
function employmentListIn(quote: string, source: string): string {
  if (!LIST_SEPARATOR.test(quote) && !quote.includes("\t")) return quote;
  const quoted = collapseSpace(quote);
  let formColumn = -1;
  let headerWidth = 0;
  const matches = new Set<string>();
  for (const line of source.split(/\r?\n/)) {
    // 첫 칸이 빈 탭 표에서 탭은 열 구분자다. 세로줄 표의 바깥 테두리만 걷어낸다.
    const cells = line.replace(/^ *\||\| *$/g, "").split(/[|\t]/).map(collapseSpace);
    if (cells.length < 2) {
      formColumn = -1;
      continue;
    }
    const header = cells.findIndex((cell) => /^(?:고용|채용|근무)\s*(?:형태|구분)$/.test(cell));
    if (header !== -1) {
      formColumn = header;
      headerWidth = cells.length;
      continue;
    }
    if (formColumn < 0 || cells.length !== headerWidth || !collapseSpace(line).includes(quoted)) continue;
    const form = cells[formColumn] ?? "";
    matches.add(form.includes(quoted) ? quote : (form && quoted.includes(form) ? form : ""));
  }
  return matches.size === 0 ? quote : matches.size === 1 ? [...matches][0] : "";
}

/**
 * 한 문장에 형태를 나란히 적었는데('정규직, 계약직') AI가 그 가운데 하나만 옮기면, 엔진은 그 문장을 한 형태로 알고 ①을 낸다
 * (엔진은 AI가 형태마다 나눠 답해야 목록인 줄 안다). 코드가 문장을 읽어 AI가 옮기지 않은 형태를 표기로 더한다.
 * 그러면 엔진의 목록 규칙이 ④로 둔다.
 * - 나열하는 말(쉼표, 빗금, 및, 또는 등)로 나눈 마디마다 형태를 읽고, 한 마디에 한 형태만 적혀 있을 때만 센다.
 * - 괄호 안의 말은 앞말의 설명으로 보고 읽지 않는다 ('계약직(정규직 전환 가능)', '인턴(기간제근로자)', '비정규직(계약직)').
 * - 서로 다른 마디에 서로 다른 형태가 둘 이상 있을 때만 목록으로 본다. '정규직, 수습 3개월'은 목록이 아니다.
 * - '우대', '경험', '동일' 같은 말이 든 마디는 읽지 않는다 ('정규직, 인턴 경험자 우대'는 정규직 한 가지다).
 */
function withListedForms(marks: EmploymentMark[], texts: SourceTexts): EmploymentMark[] {
  const result = [...marks];
  const sentenceOf = (mark: EmploymentMark) => JSON.stringify([mark.sourceName, mark.where, mark.text]);
  const read = new Set<string>();
  for (const mark of marks) {
    const sentence = sentenceOf(mark);
    if (read.has(sentence)) continue;
    read.add(sentence);
    const source = mark.sourceName === SOURCE_NAMES.posting ? texts.posting : texts.comparison ?? "";
    const list = employmentListIn(mark.text, source);
    const parts = list.replace(/\([^()]*\)|\[[^[\]]*\]/g, " ").split(LIST_SEPARATOR);
    const listed = new Set(
      parts.flatMap((part) => {
        const description = part.replace(/^\s*(?:고용형태\s*[:：]\s*)?경력(?:직)?[은는]\s*/, "");
        if (NOT_THIS_POSITION.test(description) || NEGATED_FORM.test(description)) return [];
        const forms = READABLE_FORMS.filter((form) => statesForm(form, part));
        return forms.length === 1 ? forms : [];
      }),
    );
    if (listed.size < 2) continue;
    const marked = new Set(marks.filter((other) => sentenceOf(other) === sentence).map((other) => other.value));
    for (const form of listed) {
      if (marked.has(form)) continue;
      const added: EmploymentMark = { ...mark, value: form };
      delete added.conversion;
      result.push(added);
    }
  }
  return result;
}

/** 0 이상의 수인지 (금액은 정수만) */
function isCount(value: unknown, integer: boolean): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && (!integer || Number.isInteger(value));
}

/**
 * 보수 후보를 검사해 판정 재료로 바꾼다 (판정 규칙 D).
 * - 금액은 코드가 문장에서 읽은 금액 조각(amountSpansIn)의 금액이거나, 범위의 높은 금액이어야 한다.
 *   아니면 금액과 단위를 버린다 (field "amount"). 범위면 amount는 늘 낮은 금액이고 amountMax에 높은 금액을 넣는다.
 * - 수습 기간의 금액인지(probation)와 고정 수당이 들어 있다고 적었는지(includesFixedPay)는 코드가 문장에서 읽는다.
 * - 단위는 그 단위를 가리키는 말이 그 금액 조각 바로 앞 토막이나 바로 뒤('원/월')에 있어야 한다 (unitWrittenAt).
 *   문장의 다른 금액 앞에 적힌 단위 말은 받지 않는다. 없으면 단위만 버리고 (field "unit"), 문장에서 확인한 금액은 남긴다.
 *   엔진은 단위 없는 금액을 최저임금과 견주지 않고, 어느 단위인지 묻는다 ('급여: 3,000만원').
 * - 주 근무시간은 AI의 답을 쓰지 않고 코드가 문장에서 읽는다(weeklyHoursIn). AI가 시간을 답했는데
 *   코드가 다른 값을 읽거나 읽지 못하면 dropped에 적는다 (field "weeklyHours").
 * - 금액도 시간도 없는 급여 문장('급여: 회사 내규에 따름')은 그대로 남긴다.
 */
export function verifyPay(candidates: readonly unknown[], texts: SourceTexts, asOf: string): Verified<PayMark> {
  const marks: PayMark[] = [];
  const dropped: Dropped[] = [];
  for (const raw of candidates) {
    const checked = checkCommon(raw, PAY_WHERE, texts, dropped);
    if (!checked) continue;
    const { unit, amount, weeklyHours } = checked.item;
    if (
      typeof unit !== "string" ||
      (unit !== "" && !PAY_UNITS.includes(unit)) ||
      !isCount(amount, true) ||
      !isCount(weeklyHours, false)
    ) {
      dropped.push({ text: checked.text, reason: "bad-value" });
      continue;
    }

    const mark: PayMark = markBase(checked, asOf);
    const removed = (field: "amount" | "unit" | "weeklyHours") =>
      dropped.push({ text: checked.text, reason: "value-not-in-text", field });

    const spans = amountSpansIn(checked.text);
    if (amount === 0 && spans.length > 0) removed("amount");
    if (amount > 0) {
      const matching = spans.map((span, i) => ({ span, i }))
        .filter(({ span }) => span.amount === amount || span.max === amount);
      const byUnit = unit === "" ? [] : matching.filter(({ i }) => unitWrittenAt(unit as PayUnit, checked.text, spans, i));
      const possible = byUnit.length ? byUnit : matching;
      const exact = possible.filter(({ span }) => span.amount === amount);
      const candidates = exact.length ? exact : possible;
      // 같은 금액을 다시 풀어 쓴 조각은 보존하고, 범위·단위·수습 여부가 갈리면 하나를 고르지 않는다.
      const signatures = candidates.length > 1 ? candidates.map(({ span, i }) => JSON.stringify([
        span.amount, span.max, isProbationSpan(checked.text, spans, i),
        PAY_UNITS.filter((u) => unitWrittenAt(u as PayUnit, checked.text, spans, i)),
      ])) : [];
      const index = new Set(signatures).size <= 1 && candidates.length ? candidates[0].i : -1;
      if (index === -1) removed("amount");
      else {
        // 범위는 낮은 금액으로 견준다. AI가 높은 금액을 답해도 낮은 금액을 쓴다.
        const span = spans[index];
        mark.amount = span.amount;
        if (span.max !== undefined) mark.amountMax = span.max;
        if (unit !== "" && unitWrittenAt(unit as PayUnit, checked.text, spans, index)) mark.unit = unit as PayUnit;
        else if (unit !== "") removed("unit");
        if (isProbationSpan(checked.text, spans, index)) mark.probation = true;
        if (statesFixedPay(checked.text)) mark.includesFixedPay = true;
        // 상여금이 들어 있다고 적었는지도 코드가 문장에서 읽는다 (매월 준다고 적힌 상여금은 빼고).
        // 일부만 인용해도 같은 줄에 있는 별도 상여액을 찾는다. 위치는 공백을 줄인 글에서, 근거는 원문에서 가져온다.
        const lines = (texts[checked.source] ?? "").split(/\r?\n/).map((raw) => ({ raw, text: collapseSpace(raw) }))
          .filter((line) => line.text.includes(checked.text));
        const line = lines.length === 1 && lines[0].text.indexOf(checked.text) === lines[0].text.lastIndexOf(checked.text)
          ? lines[0] : { raw: checked.quote, text: checked.text };
        const offset = line.text.indexOf(checked.text);
        const bonus = combinedBonusTerms(candidates.map(({ span }) => bonusIncludedIn(line.text, {
          start: offset + span.start, end: offset + span.end,
        })));
        for (const { span } of candidates) {
          const separate = separateMonthlyBonus(line.text, offset + span.start);
          if (separate) {
            mark.separateMonthlyBonus = separate;
            mark.text = line.raw.trim();
            break;
          }
        }
        if (bonus !== undefined) {
          mark.includesBonus = bonus;
          mark.text = line.raw.trim();
        }
      }
    }

    const hours = weeklyHoursIn(checked.text);
    if (hours !== undefined) mark.weeklyHours = hours;
    if (weeklyHours > 0 && weeklyHours !== hours) removed("weeklyHours");

    marks.push(mark);
  }
  return { marks, dropped };
}
