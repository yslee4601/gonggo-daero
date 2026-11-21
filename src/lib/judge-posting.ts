/**
 * 공고 한 건 판정 (기준 문서 5장 1~5단계를 잇는다).
 *
 * 1. 연락처 가리기 → 2. AI로 문장 뽑기 → 3. 원문 일치·허용 값 검사 → 5. 엔진 판정.
 * AI가 실패하거나 틀린 답을 내면 ④ 근거 부족으로 두고 그 사실을 알린다. 추측으로 채우지 않는다.
 * 서버에서만 부른다 (deps.ask가 실제 AI 호출이면 키가 필요하다).
 */
import type { CompanyFact, Evidence, Verdict } from "@/types";
import { judgeEntry } from "@/engine/entry";
import { withDirection } from "@/engine/korean";
import { judgeLocation } from "@/engine/location";
import type { LocationMark } from "@/engine/location";
import { postingEvidence } from "@/engine/marks";
import {
  canReadRegion,
  compareRegions,
  currentSido,
  describeRegion,
  normalizeSido,
  regionOf,
  type Region,
} from "@/engine/region";
import type { AskModel } from "./ai/client";
import { extractCandidates } from "./ai/extract";
import { locationRoleLookup } from "./ai/location-role";
import { maskContacts, type MaskCounts } from "./ai/mask";
import { SOURCE_NAMES, verifyEntry, verifyLocation, type Dropped, type SourceTexts } from "./ai/verify";

export interface JudgePostingInput {
  posting: string;
  /** 같은 공고의 두 번째 게시본 (있으면) */
  comparison?: string;
  condition: "entry" | "location";
  /** 회사 사실 (근무지 판정에 쓴다) */
  facts?: CompanyFact[];
  /** 기준일 (YYYY-MM-DD). 공고를 받은 날 */
  asOf: string;
}

export interface JudgePostingDeps {
  ask: AskModel;
}

export interface JudgePostingResult {
  verdict: Verdict;
  /** 가린 연락처 개수 (공고 본문 + 두 번째 게시본) */
  masked: MaskCounts;
  /** 검사에서 버리거나 지운 것 */
  dropped: Dropped[];
  /** AI 호출이 실패했거나 정해진 틀로 답하지 않았다 */
  aiFailed: boolean;
  /** 글이 너무 길어 AI에 보내지 않았다 */
  tooLong: boolean;
  /**
   * aiFailed일 때만: 서버 기록용 실패 까닭. 화면에 내지 않는다.
   * client.ts의 오류는 상태 코드와 오류 종류만, extract.ts의 오류는 정해진 문장만 담아 공고 글이 없다.
   */
  aiError?: string;
}

/** 가린 공고 본문 + 두 번째 게시본의 최대 글자 수. 넘으면 AI를 부르지 않는다 (요금·시간 한도). */
export const MAX_TEXT_LENGTH = 12_000;

const TOO_LONG_REASON =
  "붙여넣은 글이 너무 깁니다. 채용공고 본문만 붙여 넣어 주세요. 글을 읽지 않아 근거 부족으로 두었습니다.";

const UNREAD_PLACE_REASON =
  "근무지 문장 가운데 AI가 지역을 읽어 내지 못한 것이 있어 판정하지 않았습니다. 아래 문장을 직접 확인해 주세요.";

const AI_FAILED_REASON =
  "AI가 공고를 읽지 못했습니다. 잠시 뒤 다시 시도해 주세요. 공고 문장 없이는 판정할 수 없어 근거 부족으로 두었습니다.";

/** Error가 아닌 값이 던져졌을 때 aiError에 남기는 글 (던진 값은 무엇이 들었는지 몰라 남기지 않는다) */
const UNKNOWN_ERROR = "알 수 없는 오류";

const FALLBACK_QUESTIONS: Record<JudgePostingInput["condition"], string> = {
  entry: "신입도 지원할 수 있나요?",
  location: "실제로 일하는 곳은 어디인가요?",
};

function judge(
  input: JudgePostingInput,
  candidates: readonly unknown[],
  texts: SourceTexts,
): { verdict: Verdict; dropped: Dropped[] } {
  if (input.condition === "entry") {
    const { marks, dropped } = verifyEntry(candidates, texts, input.asOf);
    return { verdict: judgeEntry(marks), dropped };
  }
  const { marks: verifiedMarks, dropped } = verifyLocation(candidates, texts, input.asOf);
  const facts = input.facts ?? [];
  function roleLookup(source: keyof SourceTexts) {
    const quotes = verifiedMarks.filter((mark) => mark.sourceName === SOURCE_NAMES[source] && !mark.where.endsWith("제목"));
    return locationRoleLookup(texts[source] ?? "", new Set(quotes.map((mark) => mark.text)));
  }
  const postingRole = roleLookup("posting");
  const comparisonRole = roleLookup("comparison");
  const marks = verifiedMarks.map((mark) => {
    const lookup = mark.sourceName === SOURCE_NAMES.posting ? postingRole : comparisonRole;
    return { ...mark, ...lookup.contextFor(mark.text) };
  });
  const groups = groupBy(marks, (mark) => mark.role);
  const namedRoles = new Set([...postingRole.namedRoles, ...comparisonRole.namedRoles, ...groups.keys()]);
  namedRoles.delete("");
  const explicitSources = new Set<string>();
  for (const [sourceName, lookup] of [[SOURCE_NAMES.posting, postingRole], [SOURCE_NAMES.comparison, comparisonRole]] as const) {
    if ([...lookup.namedRoles].some((role) => role.startsWith("role:"))) explicitSources.add(sourceName);
  }
  if (groups.size > 1 || groups.has("ambiguous") || (groups.has("") && namedRoles.size > 1)) {
    // 모든 직무에 같은 지역이 명시되었으면 평소처럼 공식 주소와 대조할 수 있다.
    const first = readableRegion(marks[0]);
    if (first && marks.every((mark) => {
      const region = readableRegion(mark);
      return region && describeRegion(region) === describeRegion(first);
    })) return judgeLocationGroup(marks, facts, dropped);
    for (const [role, group] of groups) {
      if (!role.startsWith("role:") || group.length < 2) continue;
      const result = judgeLocationGroup(group, facts, dropped, explicitSources);
      if (result.verdict.code === "CONFLICT") return result;
    }
    // 제목이나 다른 게시본에 직무 표기가 빠진 경우, 원문에 직무가 하나면 함께 비교한다.
    // 상세 문장끼리는 해당 게시본 자체에 직무가 명시됐을 때만 같은 자리로 본다.
    if (namedRoles.size === 1 && !groups.has("ambiguous")) {
      return judgeLocationGroup(marks, facts, dropped, explicitSources);
    }
    return {
      verdict: {
        condition: "location",
        code: "NO_EVIDENCE",
        reason: "근무지 표기가 어느 한 모집단위에 함께 적용되는지 확인할 수 없습니다.",
        evidence: marks.map(postingEvidence),
        questions: ["제가 지원하는 모집단위의 실제 근무지는 어디인가요?"],
        aiWritten: [],
      },
      dropped,
    };
  }
  const role = groups.keys().next().value;
  return judgeLocationGroup(marks, facts, dropped, namedRoles.size <= 1 || role?.startsWith("role:") ? explicitSources : undefined);
}

type LocatedMark = LocationMark & { sourceLine: string; inWorkplaceCell: boolean };

function judgeLocationGroup(
  marks: LocatedMark[],
  facts: CompanyFact[],
  dropped: Dropped[],
  explicitSources: ReadonlySet<string> = new Set(),
): { verdict: Verdict; dropped: Dropped[] } {

  // 1. 여러 곳을 적은 목록은 엔진에 넘기지 않는다.
  //    (가) AI가 한 문장을 지역마다 나눠 답한 경우 ('인천, 부산, 강원')
  //    (나) 같은 칸 안의 여러 줄이 서로 다른 지역을 적은 경우 (근무지 아래에 줄마다 한 곳씩 적은 목록)
  //    엔진의 불일치 규칙은 문장마다 한 곳을 말한다고 보고 서로 견주기 때문에, 그대로 넘기면
  //    목록 안의 지역끼리 '서로 다르다'는 틀린 ②가 나온다.
  const list = placesListed(marks, explicitSources);
  if (list) {
    // 목록을 빼고도 다른 칸의 문장들이 서로 어긋나면, 그 불일치(②)는 그대로 알린다.
    const others = marks.filter((mark) => !list.marks.has(mark));
    const othersVerdict = judgeLocation(others, facts);
    if (othersVerdict.code === "CONFLICT") return { verdict: othersVerdict, dropped };

    const listed = list.places;
    const places = [...listed.slice(0, -1), withDirection(listed[listed.length - 1])].join(", ");
    const where = list.acrossLines ? "공고의 근무지에" : "공고의 근무지 문장 하나에";
    return {
      verdict: {
        condition: "location",
        code: "NO_EVIDENCE",
        reason: `${where} 지역이 여러 곳 적혀 있습니다(${listed.join(", ")}). 이 가운데 어디에서 일하게 되는지는 공고만으로 알 수 없습니다.`,
        evidence: marks.map(postingEvidence),
        questions: [`근무지가 ${places} 적혀 있는데, 제가 지원하는 자리는 어디에서 일하게 되나요?`],
        aiWritten: [],
      },
      dropped,
    };
  }

  const engineVerdict = judgeLocation(marks, facts);
  // 불일치(②)는 가장 먼저 알린다. 아래의 두 검사는 ②를 가리지 않는다.
  if (engineVerdict.code === "CONFLICT") return { verdict: engineVerdict, dropped };

  // 2. 지역을 읽어 내지 못한 근무지 문장이 있으면 엔진의 판정을 쓰지 않고 ④로 둔다.
  //    - 문장에 없는 지역 값을 지운 경우
  //    - AI가 시·도, 시·군·구, 본사·협의를 모두 비워 둔 경우
  //    엔진은 값이 하나도 없는 문장을 빼고 보므로, 남은 문장만으로 잘못된 ①이 나올 수 있다.
  const unreadPlace =
    dropped.some((item) => item.reason === "value-not-in-text") || marks.some(hasNoPlace);

  // 3. AI가 한 곳만 답했어도, 문장에 시·도 이름이 둘 이상 적혀 있으면 ①을 내지 않는다.
  //    AI가 지시문을 따르지 않아도 틀린 ①이 나오지 않게 하는 코드 쪽 검사다.
  //    이 검사는 문장을 판정에서 빼지 않는다. 그래서 다른 문장과의 불일치(②)는 위에서 그대로 나온다.
  //    통근 설명('서울 강남역에서 20분')처럼 근무지가 아닌 시·도가 적힌 문장도 여기에 걸려 ④가 된다.
  if (engineVerdict.code === "CONFIRMED" || unreadPlace) {
    const written = severalSidosWritten(marks);
    if (written) {
      return {
        verdict: {
          condition: "location",
          code: "NO_EVIDENCE",
          reason: `공고의 근무지 문장에 시·도 이름이 여러 개 적혀 있습니다(${written.join(", ")}). 일하는 곳이 한 곳인지 확인할 수 없어 확정하지 않았습니다. 아래 문장을 직접 확인해 주세요.`,
          // 무엇과 견주다 멈췄는지 보이게, 엔진이 본 근거(공고 문장과 공식 주소)를 그대로 둔다.
          evidence: unreadPlace ? marks.map(postingEvidence) : engineVerdict.evidence,
          questions: [`근무지 문장에 적힌 ${written.join(", ")} 가운데 실제로 일하는 곳은 어디인가요?`],
          aiWritten: [],
        },
        dropped,
      };
    }
  }

  if (unreadPlace) {
    return {
      verdict: {
        condition: "location",
        code: "NO_EVIDENCE",
        reason: UNREAD_PLACE_REASON,
        evidence: marks.map(postingEvidence),
        questions: [FALLBACK_QUESTIONS.location],
        aiWritten: [],
      },
      dropped,
    };
  }
  return { verdict: engineVerdict, dropped };
}

/** 같은 출처의 같은 문장인지 가리는 열쇠 */
function sentenceKey(mark: LocatedMark): string {
  return JSON.stringify([mark.sourceName, mark.sourceLine]);
}

/** 시·도 이름 뒤에 붙을 수 있는 조사 (긴 것부터). '로'는 '세종로' 같은 길 이름 때문에 넣지 않는다. */
const PARTICLES = ["이나", "이랑", "하고", "에서", "과", "와", "나", "랑", "및", "의", "은", "는", "이", "가", "을", "를", "도"];

/** 낱말이 시·도 이름이면(조사가 붙어 있어도) 적힌 이름을 돌려준다. '서울과' → '서울', '경기도' → '경기도' */
function writtenSidoOf(word: string): string | undefined {
  if (normalizeSido(word) !== undefined) return word;
  for (const particle of PARTICLES) {
    if (!word.endsWith(particle)) continue;
    const stem = word.slice(0, -particle.length);
    if (normalizeSido(stem) !== undefined) return stem;
  }
  return undefined;
}

/**
 * 문장에 글자로 적힌 시·도 이름 (적힌 그대로, 적힌 순서, 같은 시·도는 한 번만).
 * AI가 준 값과 상관없이 코드가 찾는다.
 *
 * - 낱말 하나가 통째로(또는 조사만 붙어) 시·도 이름일 때만 센다.
 *   '서울가나다병원'의 '서울', '경기도 광주시'의 '광주시', '세종로'의 '세종'은 세지 않는다.
 * - '경기 광주'처럼 띄어쓰기만 두고 적은 '광주'는 경기도 광주시를 줄여 쓴 것이라 세지 않는다.
 *   '경기, 광주', '경기와 광주', '경기 광주광역시'는 두 곳으로 센다.
 * - 같은 시·도인지는 지금의 시·도로 견준다 ('광주'와 '전남'은 2026-07-01부터 한 시·도다).
 */
export function sidosWrittenIn(text: string): string[] {
  const written: string[] = [];
  const seen: string[] = [];
  let previous: { word: string; end: number } | undefined;
  for (const match of text.matchAll(/[가-힣]+/g)) {
    const word = match[0];
    const before = previous;
    previous = { word, end: match.index + word.length };

    const name = writtenSidoOf(word);
    const sido = name === undefined ? undefined : normalizeSido(name);
    if (name === undefined || sido === undefined) continue;
    // '경기 광주', '경기도 광주'는 경기도 광주시를 줄여 쓴 것이다. 띄어쓰기만 사이에 두고 '광주'라고만 적었을 때만 그렇게 본다.
    // '경기, 광주', '경기와 광주', '경기 광주광역시'는 두 곳이다.
    const shortForGwangjuCity =
      name === "광주" &&
      before !== undefined &&
      (before.word === "경기" || before.word === "경기도") &&
      text.slice(before.end, match.index).trim() === "";
    if (shortForGwangjuCity) continue;
    const current = currentSido(sido);
    if (seen.includes(current)) continue;
    seen.push(current);
    written.push(name);
  }
  return written;
}

/** 근무지 문장 가운데 시·도 이름이 둘 이상 적힌 첫 문장의 시·도 이름들. 없으면 undefined. */
function severalSidosWritten(marks: LocationMark[]): string[] | undefined {
  for (const mark of marks) {
    const written = sidosWrittenIn(mark.text);
    if (written.length >= 2) return written;
  }
  return undefined;
}

/** 같은 출처의 같은 칸(제목, 근무지, 본문)인지 가리는 열쇠 */
function fieldKey(mark: LocationMark): string {
  return JSON.stringify([mark.sourceName, mark.where]);
}

/** 이 표기에서 읽은 지역. 읽지 못한 값은 지역으로 세지 않는다 (엔진과 '지역을 읽지 못함' 검사가 ④로 둔다). */
function readableRegion(mark: LocationMark): Region | undefined {
  const hasValue = Boolean(mark.sido?.trim() || mark.sigungu?.trim());
  if (!hasValue || !canReadRegion(mark.sido, mark.sigungu)) return undefined;
  return regionOf(mark.sido, mark.sigungu);
}

/** 이 표기들 가운데 서로 다른 곳을 가리키는 것이 있는지. '경기'와 '경기 성남시 분당구'는 다른 곳이 아니다. */
function pointApart(marks: LocationMark[]): boolean {
  const regions = marks.flatMap((mark) => {
    const region = readableRegion(mark);
    return region ? [region] : [];
  });
  return regions.some((a, i) =>
    regions.slice(i + 1).some((b) => compareRegions(a, b).relation === "different"),
  );
}

/**
 * 문장이 스스로 '여기가 근무지'라고 말하는지 ('근무지: 서울 강남구', '화성시 공장에서 근무합니다').
 * 목록의 줄('- 부산 남구', '하동 3 6 9')은 그런 말 없이 곳만 적는다.
 * 이 표현만으로는 같은 모집단위라는 근거가 되지 않는다.
 */
const STATES_WORKPLACE = /근무지|근무\s*장소|근무처|근무\s*예정지|에서\s*근무|에\s*근무|근무합니다|근무하게|근무하며|근무함/;

function groupBy<T extends LocationMark>(marks: T[], key: (mark: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const mark of marks) {
    const id = key(mark);
    const existing = groups.get(id);
    if (existing) existing.push(mark);
    else groups.set(id, [mark]);
  }
  return groups;
}

/**
 * 여러 곳을 적은 목록을 찾는다. 목록에 든 표기(marks)와 그 지역 이름(places, 적힌 순서)을 돌려준다. 없으면 undefined.
 *
 * (가) 한 문장: AI가 한 문장을 지역마다 나눠 답한 경우 ('인천, 부산, 강원' → 후보 셋. 실제 호출에서 확인).
 * (나) 한 칸의 여러 줄: 같은 출처의 같은 칸 안에서, 곳만 적은 줄들이 서로 다른 곳을 적은 경우
 *      ('근무지' 아래에 '- 부산 남구', '- 경남 하동군'. 실제 호출에서 ②가 나오던 모양). acrossLines가 true다.
 *      스스로 근무지라고 말하는 문장('근무지: 서울 강남구', '청주시 사업장에서 근무합니다')끼리만 다를 때는
 *      같은 모집단위임이 확인돼야 ②로 알린다. 직무 근거가 없으면 아래 (다)를 적용한다.
 *      곳만 적은 줄이 있고 근무지라고 말하는 줄들이 서로 어긋나지 않으면, 그 줄도 목록의 줄로 본다
 *      ('근무지: 부산 남구 (본사)' 아래에 '경남 하동군'을 이어 적은 모양은 목록의 첫 줄에 칸 이름이 붙은 것이다).
 * (다) 모집단위가 불분명하면 같은 게시본의 상세 문장끼리 다른 지역을 적어도 ④로 묻는다.
 *
 * 기준 공고와 두 번째 게시본, 제목과 근무지 칸은 서로 다른 칸이라 묶지 않는다. 그 사이의 불일치는 엔진이 ②로 알린다.
 * (가)의 문장을 뺀 나머지로 (나)를 본다. 그래서 '근무지: 성남시 분당구' 한 줄과 '배치 가능 지역: 서울, 부산' 한 줄이
 * 같은 칸에 있어도, 앞의 한 줄은 남아 제목과 견줄 수 있다.
 */
function placesListed(
  marks: LocatedMark[],
  explicitSources: ReadonlySet<string>,
): { places: string[]; marks: Set<LocationMark>; acrossLines: boolean } | undefined {
  const listed = new Set<LocationMark>();
  for (const sentence of groupBy(marks, sentenceKey).values()) {
    if (pointApart(sentence)) sentence.forEach((mark) => listed.add(mark));
  }
  let acrossLines = false;
  const rest = marks.filter((mark) => !listed.has(mark));
  for (const field of groupBy(rest, fieldKey).values()) {
    // 곳만 적은 줄이 없으면(모두 근무지라고 말하는 문장이면) 목록이 아니다.
    const stating = field.filter((mark) => mark.inWorkplaceCell || STATES_WORKPLACE.test(mark.sourceLine));
    if (stating.length === field.length) continue;
    // 명시적 근무지 두 줄은 모집단위를 확인할 때까지 남겨 둔다.
    if (pointApart(stating)) continue;
    if (!pointApart(field)) continue;
    field.forEach((mark) => listed.add(mark));
    acrossLines = true;
  }
  // 직무 근거가 없는 같은 게시본에서는 '근무지'와 '본문'이 서로 다른 자리를
  // 설명할 수 있다. 앞에서 찾은 목록을 제외한 뒤 제목과 상세 표기는 따로 보존한다.
  const remaining = rest.filter((mark) => !listed.has(mark) && !explicitSources.has(mark.sourceName));
  const fields = groupBy(remaining, (mark) => {
    const title = mark.where.endsWith("제목") && !/^근무(?:지|\s*장소|처)\s*[:：]/.test(mark.text);
    return JSON.stringify([mark.sourceName, title]);
  });
  for (const group of fields.values()) {
    if (!pointApart(group)) continue;
    group.forEach((mark) => listed.add(mark));
    acrossLines = true;
  }
  if (listed.size === 0) return undefined;

  const places: string[] = [];
  for (const mark of marks) {
    const region = listed.has(mark) ? readableRegion(mark) : undefined;
    if (region && !places.includes(describeRegion(region))) places.push(describeRegion(region));
  }
  return { places, marks: listed, acrossLines };
}

/** 시·도, 시·군·구, 본사·협의가 하나도 없는 근무지 문장 */
function hasNoPlace(mark: LocationMark): boolean {
  return mark.sido === undefined && mark.sigungu === undefined && mark.vague === undefined;
}

/**
 * 같은 문장(같은 글, 같은 출처)이 근거에 두 번 나오지 않게 한다. 순서는 지킨다.
 * verify.ts가 '지역 + 본사'를 한 문장에서 두 표기로 나누기 때문에 생긴다.
 */
function withoutDuplicateEvidence(verdict: Verdict): Verdict {
  const seen = new Set<string>();
  const evidence: Evidence[] = [];
  for (const item of verdict.evidence) {
    const key = JSON.stringify([item.text, item.sourceName]);
    if (seen.has(key)) continue;
    seen.add(key);
    evidence.push(item);
  }
  return { ...verdict, evidence };
}

function judgeDeduped(
  input: JudgePostingInput,
  candidates: readonly unknown[],
  texts: SourceTexts,
): { verdict: Verdict; dropped: Dropped[] } {
  const { verdict, dropped } = judge(input, candidates, texts);
  return { verdict: withoutDuplicateEvidence(verdict), dropped };
}

export async function judgePosting(
  input: JudgePostingInput,
  deps: JudgePostingDeps,
): Promise<JudgePostingResult> {
  const posting = maskContacts(input.posting);
  const comparison = input.comparison !== undefined ? maskContacts(input.comparison) : undefined;
  const masked: MaskCounts = {
    phone: posting.counts.phone + (comparison?.counts.phone ?? 0),
    email: posting.counts.email + (comparison?.counts.email ?? 0),
    name: posting.counts.name + (comparison?.counts.name ?? 0),
  };
  const texts: SourceTexts = { posting: posting.text };
  if (comparison !== undefined && comparison.text.trim() !== "") texts.comparison = comparison.text;

  // 빈 공고는 AI에 묻지 않는다. 엔진이 '문장을 찾지 못했다'고 판정한다.
  if (posting.text.trim() === "") {
    return { ...judgeDeduped(input, [], texts), masked, aiFailed: false, tooLong: false };
  }

  const noEvidence = (reason: string): Verdict => ({
    condition: input.condition,
    code: "NO_EVIDENCE",
    reason,
    evidence: [],
    questions: [FALLBACK_QUESTIONS[input.condition]],
    aiWritten: [],
  });

  if (posting.text.length + (texts.comparison?.length ?? 0) > MAX_TEXT_LENGTH) {
    return { verdict: noEvidence(TOO_LONG_REASON), masked, dropped: [], aiFailed: false, tooLong: true };
  }

  let candidates: unknown[];
  try {
    candidates = await extractCandidates(deps.ask, input.condition, texts);
  } catch (error) {
    // 화면에는 쉬운 말만 내고, 까닭은 서버 기록용으로 따로 돌려준다.
    return {
      verdict: noEvidence(AI_FAILED_REASON),
      masked,
      dropped: [],
      aiFailed: true,
      tooLong: false,
      aiError: error instanceof Error ? error.message : UNKNOWN_ERROR,
    };
  }

  return { ...judgeDeduped(input, candidates, texts), masked, aiFailed: false, tooLong: false };
}
