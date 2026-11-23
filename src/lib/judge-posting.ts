/**
 * 공고 한 건 판정 (기준 문서 5장 1~5단계를 잇는다).
 *
 * 1. 연락처 가리기 → 2. AI로 문장 뽑기 → 3. 원문 일치·허용 값 검사 → 5. 엔진 판정.
 * AI가 실패하거나 틀린 답을 내면 ④ 근거 부족으로 두고 그 사실을 알린다. 추측으로 채우지 않는다.
 * 서버에서만 부른다 (deps.ask가 실제 AI 호출이면 키가 필요하다).
 */
import type { CompanyFact, Evidence, Verdict } from "@/types";
import { STAGE_HEADLINE, judgeEmployment, type EmploymentMark } from "@/engine/employment";
import { judgeEntry, type EntryMark } from "@/engine/entry";
import { withDirection, withTopic } from "@/engine/korean";
import { judgeLocation } from "@/engine/location";
import { roadAddress, sameBuilding, workplaceBlocks } from "./company/workplace-address";
import type { LocationMark } from "@/engine/location";
import { postingEvidence, type PostingMark } from "@/engine/marks";
import { judgePay, type PayMark } from "@/engine/pay";
import {
  canReadRegion,
  compareRegions,
  currentSido,
  describeRegion,
  normalizeSido,
  regionOf,
  type Region,
} from "@/engine/region";
import { EMPLOYMENT_WORDS } from "@/engine/employment";
import type { AskModel } from "./ai/client";
import { CITY_NAMES } from "./ai/administrative-areas";
import { extractCandidates } from "./ai/extract";
import { LINE_BULLET, linesQuoting, locationRoleLookup, statesWorkplace, WORKPLACE_LABEL } from "./ai/location-role";
import { maskContacts, type MaskCounts } from "./ai/mask";
import { mixedEntryTable } from "./entry-table";
import { commutingPlaces, fragmentedEntry } from "./fragmented-recruitment-table";
import {
  collapseSpace,
  SOURCE_NAMES,
  verifyEmployment,
  verifyEntry,
  verifyLocation,
  verifyPay,
  type Dropped,
  type SourceTexts,
} from "./ai/verify";

export interface JudgePostingInput {
  posting: string;
  /** 같은 공고의 두 번째 게시본 (있으면) */
  comparison?: string;
  condition: "entry" | "location" | "employment" | "pay";
  /** 회사 사실 (근무지·보수 판정에 쓴다) */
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

const UNREAD_AMOUNT_REASON =
  "급여 문장 가운데 원문에 적힌 금액과 AI가 읽은 금액이 맞지 않는 것이 있어 판정하지 않았습니다. 아래 문장을 직접 확인해 주세요.";

const AI_FAILED_REASON =
  "AI가 공고를 읽지 못했습니다. 잠시 뒤 다시 시도해 주세요. 공고 문장 없이는 판정할 수 없어 근거 부족으로 두었습니다.";

/** Error가 아닌 값이 던져졌을 때 aiError에 남기는 글 (던진 값은 무엇이 들었는지 몰라 남기지 않는다) */
const UNKNOWN_ERROR = "알 수 없는 오류";

const FALLBACK_QUESTIONS: Record<JudgePostingInput["condition"], string> = {
  entry: "신입도 지원할 수 있나요?",
  location: "실제로 일하는 곳은 어디인가요?",
  employment: "고용형태는 정규직인가요, 계약직이나 인턴인가요?",
  pay: "세전 기본급은 얼마이고, 시급·월급·연봉 가운데 어느 단위로 주나요?",
};

function judge(
  input: JudgePostingInput,
  candidates: readonly unknown[],
  texts: SourceTexts,
): { verdict: Verdict; dropped: Dropped[] } {
  if (input.condition === "entry") {
    const { marks, dropped } = verifyEntry(candidates, texts, input.asOf);
    const table = !texts.comparison && mixedEntryTable(texts.posting, marks, input.asOf);
    if (table) return { verdict: table, dropped };
    const verdict = judgeEntry(marks);
    if (!texts.comparison && verdict.code === "CONFLICT") {
      const byRow = fragmentedEntry(texts.posting, marks, input.asOf);
      if (byRow) return { verdict: byRow, dropped };
    }
    return { verdict: verdict.code === "CONFLICT" ? entryWithinUnits(marks, texts, verdict) : verdict, dropped };
  }
  if (input.condition === "employment") {
    const { marks, dropped } = verifyEmployment(candidates, texts, input.asOf);
    const verdict = judgeEmployment(marks);
    // 엔진이 표기끼리 견준 판정(①·②, 그리고 '무기계약직'과 '계약직'·'인턴'이 따로 적힌 ④)은 모집단위를 가려 다시 본다.
    // 표기가 없거나 한 문장의 목록인 ④는 그대로 둔다.
    const compared = verdict.code === "CONFLICT" || verdict.code === "CONFIRMED" || apart(verdict);
    return { verdict: compared ? employmentWithinUnits(marks, texts, verdict) : verdict, dropped };
  }
  if (input.condition === "pay") {
    const { marks, dropped } = verifyPay(candidates, texts, input.asOf);
    // AI가 금액을 답했는데 코드가 문장에서 그 금액을 확인하지 못한 문장이 있으면 엔진을 부르지 않는다.
    // 엔진은 그 문장을 금액 없는 문장으로 보므로 '금액이 적혀 있지 않다'거나,
    // 남은 금액만으로 ①·②를 낼 수 있기 때문이다 (근무지의 '지역을 읽지 못함'과 같은 처리).
    // 단위만 확인하지 못한 문장은 금액을 남겨 엔진에 넘긴다. 엔진이 어느 단위인지 묻는다.
    const unreadAmount = dropped.some(
      (item) => item.reason === "value-not-in-text" && item.field === "amount",
    );
    if (unreadAmount) {
      return {
        verdict: {
          condition: "pay",
          code: "NO_EVIDENCE",
          reason: UNREAD_AMOUNT_REASON,
          evidence: marks.map(postingEvidence),
          questions: [FALLBACK_QUESTIONS.pay],
          aiWritten: [],
          headline: "급여를 확인해야 해요",
        },
        dropped,
      };
    }
    return { verdict: judgePay(withPayRoles(marks, texts), input.facts ?? [], input.asOf), dropped };
  }
  const { marks: verified, dropped } = verifyLocation(candidates, texts, input.asOf);
  // 제목에 적힌 채용설명회·박람회 장소는 근무지 표기가 아니다 (11-21 통화). 다른 문장과 견주지 않는다.
  // 한 낱말 '전남광주'를 AI가 '전남'과 '광주'로 나눠 답한 것은 한 곳으로 합친다 (실제 공고 30건에서 찾음).
  const verifiedMarks = mergeSplitSidoName(verified.filter((mark) => !isEventPlaceTitle(mark)));
  const facts = input.facts ?? [];
  function roleLookup(source: keyof SourceTexts) {
    const quotes = verifiedMarks.filter((mark) => mark.sourceName === SOURCE_NAMES[source] && !mark.where.endsWith("제목"));
    return locationRoleLookup(texts[source] ?? "", new Set(quotes.map((mark) => mark.text)));
  }
  const postingRole = roleLookup("posting");
  const comparisonRole = roleLookup("comparison");
  const marks = verifiedMarks.map((mark) => {
    const lookup = mark.sourceName === SOURCE_NAMES.posting ? postingRole : comparisonRole;
    const context = lookup.contextFor(mark.text);
    const kept = withoutExcludedPlaces(context.sourceLine);
    if (kept !== context.sourceLine) {
      const place = mark.sigungu?.trim().split(/\s+/).at(-1) || mark.sido;
      const sido = mark.sido && normalizeSido(mark.sido);
      const statedSido = sido && currentSido(sido);
      const hasSido = (line: string) => sidoMentions(line).some((mention) => mention.sido === statedSido);
      const lostSido = sido && hasSido(context.sourceLine) && !hasSido(kept);
      if (lostSido || (place && context.sourceLine.includes(place) && !kept.includes(place))) {
        return { ...mark, ...context, sido: undefined, sigungu: undefined, vague: undefined };
      }
    }
    return { ...mark, ...context };
  });
  const groups = groupBy(marks, (mark) => mark.role);
  const namedRoles = new Set([...postingRole.namedRoles, ...comparisonRole.namedRoles, ...groups.keys()]);
  namedRoles.delete("");
  const explicitSources = new Set<string>();
  for (const [sourceName, lookup] of [[SOURCE_NAMES.posting, postingRole], [SOURCE_NAMES.comparison, comparisonRole]] as const) {
    if ([...lookup.namedRoles].some((role) => role.startsWith("role:"))) explicitSources.add(sourceName);
  }
  const coveredRoles = new Set(marks.filter((mark) => !mark.where.endsWith("제목")).flatMap((mark) => mark.coveredRoles));
  const missingRole = namedRoles.size > 1 && [...namedRoles].some((role) => role !== "ambiguous" && !coveredRoles.has(role));
  if (missingRole || groups.size > 1 || groups.has("ambiguous") || (groups.has("") && namedRoles.size > 1)) {
    // 모든 직무에 같은 지역이 명시되었으면 평소처럼 공식 주소와 대조할 수 있다.
    const first = readableRegion(marks[0]);
    if (!missingRole && first && marks.every((mark) => {
      const region = readableRegion(mark);
      return region && describeRegion(region) === describeRegion(first);
    })) return judgeLocationGroup(marks, facts, dropped);
    for (const [role, group] of groups) {
      if (!(role.startsWith("role:") || role.startsWith("tag:"))) continue;
      // 근무지가 붙은 대괄호 표제로 나눈 직무 안에서도 명시된 두 근무지를 따로 견준다.
      const tagged = role.startsWith("tag:");
      const scoped = tagged ? group.filter((mark) => mark.explicitTag) : group;
      if (scoped.length < 2) continue;
      const sources = tagged ? new Set(scoped.map((mark) => mark.sourceName)) : explicitSources;
      const result = judgeLocationGroup(scoped, facts, dropped, sources);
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
        headline: "지원할 모집단위의 근무지를 확인해야 해요",
      },
      dropped,
    };
  }
  const role = groups.keys().next().value;
  return judgeLocationGroup(marks, facts, dropped, namedRoles.size <= 1 || role?.startsWith("role:") ? explicitSources : undefined);
}

/** 줄 맨 앞의 대괄호 표제. 앞에 글머리표나 번호가 붙어 있어도 된다 ('■ [영업]', '1. [개발] 계약직', '【영업】'). */
const HEADING_BULLET = /^(?:[-*•·ㆍ■□▶▷◆◇○●※]\s*|\d+[.)]\s*)/;
function bracketHeading(line: string) {
  return /^[[【［]([^\]】］]+)[\]】］]\s*(.*)$/.exec(line.replace(HEADING_BULLET, ""));
}

/** 제목 줄임을 알리는 말 ('[회사명] 2026년 하반기 채용', '[회사명] 청년인턴 모집 공고') */
const TITLE_WORD = /채용|모집|공고|공채|선발|초빙/;

/** '모집분야: 영업'처럼 모집단위를 알리는 표제 줄 (location-role.ts가 읽는 칸 이름과 같다) */
const ROLE_FIELD_LINE = /^(?:모집\s*(?:단위|분야|직무)|채용\s*분야|직무)\s*[:：]/;

/** 대괄호 안에 적힌 것이 모집단위를 알리는 칸 이름일 때 ('[모집분야] 영업'). 모집단위 이름은 대괄호 뒤에 적혀 있다. */
const ROLE_LABEL = /^(?:모집|채용)?(?:단위|분야|부문|직무|직종)$/;

/**
 * 공고의 칸 이름과 알림말로 잘 알려진 낱말 (띄어쓰기를 뺀 글자).
 * 대괄호 표제가 이 낱말 그대로이거나 이 낱말들을 이어 붙인 것일 때만 칸 이름으로 본다
 * ('[근무조건]', '[공통 근무조건]', '[근무조건 및 복리후생]', '[채용 절차 안내]').
 * 끝말로 짐작하지 않는다. '전형', '대상', '시간', '경력'으로 끝난다고 칸 이름으로 보면 '[일반전형]', '[고졸 대상]',
 * '[단시간]', '[경력]'처럼 자리를 나누는 이름이 칸 이름이 되어, 서로 다른 자리의 형태를 견주는 틀린 ②가 난다 (#33 검토).
 * 여기에 없는 칸 이름은 모집단위 이름일 수도 있는 것으로 다룬다(bracketUnitLookup). 그때는 ②를 놓치고 ④가 될 뿐이다.
 * 낱말을 더할 때는 모집단위 이름이 될 수 없는 것만 넣는다. '경력', '대상', '전형', '시간'처럼 자리를 나누는 말은 넣지 않는다.
 */
const SECTION_WORDS: readonly string[] = [
  // 근무 조건
  "근무조건", "근로조건", "계약조건", "채용조건", "근무환경", "근무형태", "근로형태", "근무시간", "근무지", "근무장소", "근무지역",
  "근무위치", "근무처", "근무요일", "근무일시", "근무기간", "계약기간", "수습기간", "휴무", "휴가", "휴일",
  "고용형태", "채용형태", "계약형태", "급여조건", "급여", "보수", "임금", "연봉", "복리후생", "복지", "혜택", "처우",
  // 자격
  "지원자격", "자격요건", "응시자격", "자격조건", "필수자격", "필수요건", "필수사항", "우대사항", "우대조건", "우대요건",
  "학력", "학력사항", "학력조건", "전공", "연령", "나이", "성별", "병역", "자격증", "인원",
  // 기준 문서 4-2 A가 지원자격으로 보는 칸들. '경력'만은 넣지 않는다('[신입]'·'[경력]'은 자리를 나누는 이름이다).
  "경력사항", "경력조건", "경력요건", "자격사항", "응시요건", "채용구분", "모집구분",
  // 업무와 소개
  "담당업무", "주요업무", "수행업무", "직무내용", "업무내용", "직무소개", "업무소개", "모집요강", "채용개요", "모집개요",
  "회사소개", "기업소개", "조직소개", "팀소개", "인재상", "이런분을찾아요", "면접안내", "모집인원", "채용인원",
  // 절차와 접수
  "전형절차", "채용절차", "전형방법", "전형일정", "채용일정", "접수기간", "모집기간", "접수방법", "지원방법", "제출서류", "구비서류",
  "문의처", "접수처", "문의", "채용안내", "모집안내", "채용공고", "모집공고",
  // 알림말과 묶는 말
  "기타사항", "유의사항", "참고사항", "안내사항", "주의사항", "공통사항", "공통", "기타", "필수", "우대", "공지", "안내", "알림", "비고",
  "중요", "필독", "참고", "주의", "유의", "급구", "긴급", "마감", "일정", "절차", "세부", "상세", "추가",
];

/** 이름(띄어쓰기 없음)을 SECTION_WORDS의 낱말만으로 남김없이 나눌 수 있는가 ('공통근무조건' = 공통 + 근무조건) */
function madeOfSectionWords(name: string): boolean {
  const reachable = [true, ...Array<boolean>(name.length).fill(false)];
  for (let at = 0; at < name.length; at += 1) {
    if (!reachable[at]) continue;
    for (const word of SECTION_WORDS) {
      if (name.startsWith(word, at)) reachable[at + word.length] = true;
    }
  }
  return name.length > 0 && reachable[name.length];
}

/**
 * 대괄호 표제가 모집단위 이름이 아니라 공고의 칸 이름이나 알림말인가 ('[근무조건]', '[지원자격]', '[기타사항]', '[공통]').
 * 이런 표제 아래의 글은 한 자리 안의 항목이다. 대괄호가 여러 개라는 것만으로 자리를 나누지 않는다.
 * '및', 가운뎃점, 빗금, 쉼표로 이은 이름은 마디마다 본다 ('[근무조건 및 복리후생]').
 */
function isSectionLabel(name: string): boolean {
  const parts = name.split(/및|[·ㆍ/,&]/).filter((part) => part !== "");
  return parts.length > 0 && parts.every(madeOfSectionWords);
}

/** 표의 머리 칸 가운데 고용형태 열을 알리는 이름 ('고용형태', '채용형태', '근무형태', '채용구분'). 띄어쓰기를 뺀 글자로 견준다. */
const FORM_COLUMN = /형태$|^(?:채용|고용)구분$/;
const COMMON_ENTRY_SCOPE = "공통 지원자격";
/** 줄 자체에서 전체 직무에 적용되는 고용형태라고 명시한 단일 항목. */
const COMMON_FORM = /^(?:\[(?:공통|공통사항)\]\s*)?(?:모든|전체|전)\s*(?:모집\s*(?:단위|분야)|직무|직종|부문)(?:의|에)?\s*(?:공통(?:으로)?\s*)?(?:고용|채용|근로|근무)\s*형태(?:\s*[:：]|는|가)/;

/**
 * 공고 글에서 대괄호 표제와 표의 행으로 나눈 모집단위를 읽는다. 돌려주는 함수는 문장(quote)이 적힌 모집단위들을 준다(없으면 빈 목록).
 * 표는 머리 줄에 모집분야 열과 고용형태 열이 함께 있을 때만 읽는다 ('모집분야 | 인원 | 고용형태'). 그 아래 행마다
 * 모집분야 칸의 값이 그 행의 모집단위다. 칸은 탭이나 세로줄로 나눈다. 칸 수가 머리 줄과 다른 행은 읽지 않는다.
 * ('모집분야 | 영업', '고용형태 | 정규직'처럼 칸 이름과 값을 한 줄씩 적은 것은 표의 행이 아니다.)
 * 칸이 둘뿐인 줄은 값이 열 이름처럼 생긴 칸 이름·값 줄일 수도 있다('모집분야 | 경력', '직무 | 신입/경력').
 * 바로 아래 줄이 '지원자격 | …'처럼 칸 이름으로 시작하면 머리 줄로 읽지 않는다.
 * - '[영업]' 줄부터 다음 모집단위 표제 전까지가 그 모집단위다. 표제와 같은 줄에 적힌 글('[영업] 정규직')도 그 모집단위다.
 * - '[모집분야] 영업'은 '모집분야: 영업'과 같다. 대괄호 뒤(없으면 다음 줄)의 '영업'이 모집단위 이름이다.
 * - 글의 첫 줄(제목)의 '[회사명] … 채용'은 모집단위가 아니다.
 * - 목록에 없는 대괄호 이름은 한 번 나오는 것과 되풀이되는 것을 둘 다 모집단위의 열쇠에 넣는다 (아래 주석).
 * - '[고용형태]', '[근무조건]' 같은 칸 이름은 모집단위를 바꾸지 않는다. 그 줄은 위의 모집단위에 딸린다
 *   (모든 칸을 대괄호로 적는 양식: '[모집분야] 영업', '[고용형태] 정규직'). 근무지의 '모집분야: …' 읽기와 같다.
 *   모집단위들 뒤에 붙은 공통 칸은 마지막 모집단위에 붙어 읽힌다.
 * - 같은 문장이 여러 모집단위에 똑같이 적혀 있으면 그 모집단위를 모두 돌려준다.
 * 칸 이름인지는 잘 알려진 낱말(SECTION_WORDS) 그대로일 때만 안다. 목록에 없는 칸 이름은 모집단위 이름일 수도 있는 것으로 다룬다.
 * 그때는 두 칸의 형태가 어긋나도 ②가 아니라 ④가 된다(놓치는 ②). 틀린 ②보다 낫다고 보았다.
 */
function bracketUnitLookup(
  source: string,
  sourceName: keyof SourceTexts,
  titles: readonly string[] = [],
  rowRoles: readonly string[] = [],
  valueColumn: { test(name: string): boolean } = FORM_COLUMN,
) {
  const lines = source.split(/\r?\n/).map((raw) => ({ raw, line: collapseSpace(raw) }));

  // 먼저 대괄호 표제를 모두 읽는다.
  const headings = lines.map(({ line }) => {
    const heading = bracketHeading(line);
    if (!heading) return undefined;
    const name = heading[1].replace(/\s/g, "");
    return { line, name, shown: collapseSpace(heading[1]), rest: heading[2].trim(), role: ROLE_LABEL.test(name) };
  });
  const found = headings.flatMap((heading) => (heading ? [heading] : []));
  // '[모집분야] 영업'처럼 칸 이름으로 모집단위를 알리는 글인가.
  // 값 없이 '[모집분야]'만 한 번 적힌 것은 모집분야를 늘어놓는 칸의 제목이라 세지 않는다.
  const roleLabels = found.filter((heading) => heading.role);
  const declared = roleLabels.some((heading) => heading.rest !== "") || roleLabels.length >= 2;
  // 글의 첫 줄 '[회사명] … 채용'은 제목이다. 그 대괄호는 모집단위가 아니다. 첫 줄만 제목으로 본다.
  // - AI가 제목이라고 옮긴 글에 그 대괄호 표제가 들어 있을 때. AI가 제목에서 '정규직'처럼 값만 옮기면
  //   '[영업] 정규직' 줄에도 그 글자가 있으므로, 대괄호 표제까지 옮겼을 때만 제목으로 본다.
  // - 또는 대괄호 뒤에 '채용'·'모집' 같은 말이 올 때. 같은 모양의 줄이 또 있으면('[영업] 영업직 모집',
  //   '[개발] 개발직 모집') 제목이 아니라 모집단위 줄이다.
  const firstLine = lines.find(({ line }) => line !== "")?.line;
  const announcing = found.filter((heading) => TITLE_WORD.test(heading.rest));
  const isTitle = (heading: (typeof found)[number]) =>
    heading.line === firstLine &&
    heading.rest !== "" &&
    (titles.some((title) => title.includes(heading.line) || (heading.line.includes(title) && title.includes(heading.shown))) ||
      (announcing.length === 1 && TITLE_WORD.test(heading.rest)));
  const isCandidate = (heading: (typeof found)[number]) =>
    !heading.role && !isSectionLabel(heading.name) && !isTitle(heading);
  const count = new Map<string, number>();
  for (const heading of found.filter(isCandidate)) count.set(heading.name, (count.get(heading.name) ?? 0) + 1);

  // 대괄호 이름 가운데 어느 것이 모집단위이고 어느 것이 목록에 없는 칸 이름인지는 글의 모양에 따라 다르다.
  // - '[영업]' 아래마다 '[근무지역]', '[고용형태]'를 적은 글: 한 번 나오는 이름(영업)이 모집단위, 되풀이되는 이름(근무지역)이 칸.
  // - '[고용형태]' 아래에 '[영업] 정규직', '[개발] 계약직'을, '[근무지]' 아래에 다시 '[영업] …'을 적은 글:
  //   되풀이되는 이름(영업)이 모집단위, 한 번 나오는 이름('[인재상]')이 칸.
  // 어느 쪽인지 고르면 다른 쪽 글에서 틀린 ②가 난다(#20·#33 검토에서 두 번 그랬다). 그래서 고르지 않는다.
  // 그 줄에 걸려 있는 '한 번 나오는 이름'과 '되풀이되는 이름'을 둘 다 모집단위의 열쇠에 넣는다.
  // 둘 가운데 하나라도 다르면 다른 자리로 세므로, 어느 쪽이 진짜 모집단위든 서로 다른 자리의 형태를 견주지 않는다.
  let once = ""; // 지금 걸려 있는 '한 번 나오는 이름'
  let repeated = ""; // 지금 걸려 있는 '되풀이되는 이름'
  let declaredUnit = ""; // '[모집분야] 영업'으로 알린 모집단위
  let nameOnNextLine = false; // '[모집분야]'만 적힌 줄 다음 줄이 모집단위 이름이다
  // 글의 첫 '모집분야: …' 줄과, 그 뒤에도 모집단위일 수 있는 대괄호 표제가 나오는지 (아래에서 쓴다)
  const firstRoleLine = lines.findIndex(({ line }, index) => ROLE_FIELD_LINE.test(line) || (declared && headings[index]?.role));
  const bracketsAfterRoleLine = headings.some(
    (heading, at) => heading !== undefined && at > firstRoleLine && isCandidate(heading),
  );
  let table: { roleColumns: number[]; columns: number } | undefined; // 읽고 있는 표
  // 칸 이름에 붙은 괄호 설명을 뗀다 ('지원자격(필수)' → '지원자격')
  const withoutNote = (name: string) => name.replace(/[(（][^()（）]*[)）]/g, "");
  // 칸이 둘인 줄 바로 아래가 칸 이름·값 줄인가 ('지원자격 | 신입 지원 가능'). 줄 긋는 행('| --- | --- |')은 건너뛴다.
  // 첫 칸이 잘 알려진 칸 이름일 때만 그렇게 본다. '경력'·'신입'은 표에서 자리를 나누는 이름이기도 해서 넣지 않는다.
  const fieldLineBelow = (index: number) => {
    for (let at = index + 1; at < lines.length; at++) {
      const { line, raw } = lines[at];
      if (/^[|:\s-]+$/.test(line)) continue;
      const cells = raw.trim().replace(/^\||\|$/g, "").split(/\||\t/);
      if (cells.length !== 2) return false;
      const name = withoutNote(cells[0].replace(/\s/g, ""));
      // '경력'은 자리 이름일 수도 있다. 뒤에 명시적인 자격 칸이 이어지는지 본다.
      if (valueColumn === ENTRY_COLUMN && name === "경력") continue;
      return isSectionLabel(name);
    }
    return false;
  };
  const unitNow = () => {
    // '[모집분야] 영업' 안을 다시 '[신입]', '[경력]'으로 나눈 글도 있다. 걸려 있는 이름을 모두 열쇠에 넣는다.
    const names = [declaredUnit, once, repeated].filter((name) => name !== "");
    // 이름이 하나뿐이면 '모집분야: 영업'으로 적은 모집단위와 같은 열쇠가 된다(location-role.ts의 roleKey).
    // 기준 공고는 '모집분야: 영업', 두 번째 게시본은 '[영업]'으로 적어도 같은 자리로 센다.
    return names.length === 0 ? "" : JSON.stringify(names.length === 1 ? names[0] : names);
  };
  const rows = lines.map(({ raw, line }, index): { line: string; unit: string; role: string; cells?: string[]; firstCell?: string; preamble?: boolean; parent?: string } => {
    // 근무지 읽기(location-role.ts)가 이 줄에서 읽은 모집단위 ('모집분야: 영업' 아래의 줄, 근무지 열이 있는 표의 행)
    const role = rowRoles[index]?.startsWith("role:") ? rowRoles[index] : "";
    // 빈 줄은 표의 끝이다. 빈 줄 뒤에 이어지는 다른 표의 행을 앞 표의 모집단위로 읽지 않는다.
    if (line === "") table = undefined;
    const cells = raw.trim().replace(/^\||\|$/g, "").split(/\||\t/).map(collapseSpace);
    if (line !== "" && cells.length > 1) {
      // 머리 칸에 붙은 괄호 설명은 떼고 본다 ('지원자격(필수)', '고용형태 (계약기간)', '모집분야(직무)').
      const names = cells.map((cell) => withoutNote(cell.replace(/\s/g, "")));
      // 모집단위를 알리는 열이 둘 이상이면('모집분야 | 직무 | 고용형태') 그 값을 모두 열쇠에 넣는다.
      // 첫 열만 보면 '영업 | 내근'과 '영업 | 외근'이 한 자리가 되어 틀린 ②가 난다 (CodeRabbit).
      const roleColumns = names.flatMap((name, at) => (ROLE_LABEL.test(name) ? [at] : []));
      const header = roleColumns.length > 0 && names.some((name) => valueColumn.test(name));
      if (header && !(cells.length === 2 && fieldLineBelow(index))) {
        table = { roleColumns, columns: cells.length };
        return { line, unit: "", role, cells };
      }
      if (table) {
        // 머리 줄 아래의 줄 긋는 행('| --- | --- |')은 모집단위가 아니다.
        if (cells.every((cell) => /^:?-{3,}:?$/.test(cell))) return { line, unit: "", role, cells };
        const values = cells.length === table.columns ? table.roleColumns.map((at) => cells[at]) : [];
        // 표 안의 행인데 모집분야 칸이 비었거나(위 칸과 합친 행) 칸 수가 머리 줄과 다르면(맨 앞의 빈 칸이 지워진 행)
        // 그 행만의 자리로 센다. 모집단위 밖의 표기로 세면 '이 행의 형태가 모든 모집단위와 어긋난다'는 틀린 ②가 난다
        // (#33 여섯 번째 검토). 게시본과 줄 번호를 함께 써서 다른 게시본의 익명 행과 합치지 않는다.
        // 칸을 합친 웹 표를 복사하면 빈 칸이 빠진다. 열 위치가 모호할 때는 첫 칸의 명시적인 합계 표지를 본다.
        const labels = (values.length ? values : cells.slice(0, 1)).filter(Boolean);
        if (labels.length && labels.every((value) => /^(?:계|합계|소계|총계)$/.test(value.replace(/\s/g, "")))) {
          return { line, unit: "", role: "", cells };
        }
        const unit = values.some((value) => value !== "")
          ? JSON.stringify(values.length === 1 ? values[0] : values)
          : JSON.stringify(["표의 행", sourceName, index]);
        const parent = unitNow();
        if (parent) {
          const tableRole = `role:${unit}`;
          return { line, unit: parent, role: role && role !== tableRole ? `${role}|${tableRole}` : tableRole, cells, parent: role || `role:${parent}` };
        }
        return { line, unit, role, cells, parent: role };
      }
    } else if (line !== "") {
      table = undefined; // 칸으로 나누지 않은 줄이 나오면 표가 끝난 것이다
    }
    // 걸려 있는 대괄호 이름은, 모집단위일 수 있는 대괄호 표제가 모두 글의 첫 '모집분야: …' 줄보다 앞에 있을 때만
    // 그 줄에서 지운다.
    // - 글 머리의 '[인재상]' / '도전하는 사람' 뒤에 '모집분야: 영업', '모집분야: 개발'이 이어지는 글이 그렇다. 대괄호는 글 머리의
    //   칸 이름이고 자리는 '모집분야:' 줄이 나눈다. 지우지 않으면 '[인재상]' 하나가 모든 모집단위의 열쇠에 붙어,
    //   두 번째 게시본의 '[영업]'과 다른 자리가 된다.
    // - '모집분야:' 줄 뒤에도 대괄호 표제가 나오면('[신입]' … '모집분야: 영업' … '[경력]' … '모집분야: 영업') 대괄호가
    //   자리를 나누는 글이다. 하나도 지우지 않는다. 첫 표제만 지우면 두 게시본이 순서를 달리 적었을 때 '신입의 인턴'과
    //   '경력의 정규직'이 같은 자리(영업)로 묶여 틀린 ②가 난다 (CodeRabbit).
    // 표제와 '모집분야:' 줄이 붙어 있는지로 가르던 방식은 사이에 '모집인원: 3명' 한 줄만 끼어도 틀린 ②를 냈다
    // (#33 다섯 번째 검토). 줄 사이의 간격은 보지 않는다.
    if (index === firstRoleLine && !bracketsAfterRoleLine) {
      once = "";
      repeated = "";
    }
    const heading = headings[index];
    if (heading) {
      nameOnNextLine = false;
      if (heading.role && declared) {
        declaredUnit = heading.rest;
        nameOnNextLine = heading.rest === "";
        // 새 모집단위가 시작됐다. 앞 모집단위에 걸려 있던 이름은 이어지지 않는다.
        once = "";
        repeated = "";
      } else if (isCandidate(heading)) {
        if (count.get(heading.name) === 1) {
          once = heading.shown;
          repeated = ""; // 새 묶음이 시작됐다. 앞 묶음의 되풀이 이름은 이어지지 않는다.
        } else {
          repeated = heading.shown;
        }
      }
    } else if (nameOnNextLine && line !== "") {
      declaredUnit = line;
      nameOnNextLine = false;
    }
    const preamble = index < firstRoleLine && !declaredUnit && !role;
    const parent = role || (declaredUnit ? `role:${JSON.stringify(declaredUnit)}` : "");
    return { line, unit: unitNow(), role, preamble, parent, firstCell: cells[0] };
  });
  function keyOf(row: (typeof rows)[number]): string {
    const unit = row.unit ? `role:${row.unit}` : "";
    return row.role && unit && row.role !== unit ? `${row.role}|${unit}` : row.role || unit;
  }
  const standalone = new Set<string>();
  const children = new Map<string, Set<string>>();
  const tableParents = new Set<string>();
  const explicitEntryUnits = new Set<string>();
  const commonEntryRows = new Set<(typeof rows)[number]>();
  const entryOverviews = new Set<(typeof rows)[number]>();
  let inCommonEntry = false;
  for (const [index, row] of rows.entries()) {
    const key = keyOf(row);
    if (valueColumn === ENTRY_COLUMN) {
      // 칸 이름과 값을 세로줄·탭으로 나눈 줄은 원문에서 읽은 첫 칸을 쓴다.
      const first = row.firstCell ?? row.line;
      const heading = bracketHeading(first);
      const content = heading?.[2] ?? first.replace(HEADING_BULLET, "");
      const [label, field] = [heading?.[1] ?? "", content.split(/[:：]/, 1)[0]]
        .map((name) => withoutNote(name.replace(/\s/g, "")));
      if (heading && /^(?:공통|공통사항|공통지원자격|공통자격요건)$/.test(label)) inCommonEntry = true;
      else if (row.cells || ROLE_LABEL.test(field) || (heading && (!ENTRY_COLUMN.test(label) || label === "경력"))) inCommonEntry = false;
      // 공통 표제 아래에서도 자격 값 전체가 신입·경력 조건 한 가지일 때만 모든 직무에 적용한다.
      // '연구원은 관련 경력 3년 이상'처럼 대상을 따로 쓴 조건은 모집분야와 호칭이 달라도 남겨 둔다.
      const scope = sharedEntryScope(lines[index].raw.trim(), inCommonEntry);
      if (scope) {
        (scope === "overview" ? entryOverviews : commonEntryRows).add(row);
        continue;
      }
      // 안내 표제와 달리 직무별 업무나 자격 칸, 표의 행은 모집단위가 있다는 근거다.
      const education = /^(?:학력|전공)\s*(?:무관|불문)[.!]?$/.test(content.trim());
      if (row.cells || education || [label, field].some((name) => ENTRY_COLUMN.test(name) || /^(?:담당업무|직무내용|주요업무|수행업무|(?:최종)?학력(?:사항|조건|요건)?|전공(?:분야|사항|요건)?|자격증)$/.test(name))) {
        explicitEntryUnits.add(key);
      }
    }
    if (!key || row.preamble || (row.cells && !row.unit)) continue;
    if (!row.parent) {
      standalone.add(key);
      continue;
    }
    const siblings = children.get(row.parent) ?? new Set<string>();
    if (key !== row.parent) {
      siblings.add(key);
      if (row.cells) tableParents.add(row.parent);
    }
    children.set(row.parent, siblings);
  }
  // 일부 고용형태가 세부 표제 아래에 있으면 같은 직무의 형제 표제도 센다. 직무 자체에만
  // 형태가 적혀 있으면 그 아래의 안내 표제 때문에 별도 자리가 생기지 않는다.
  function declaredKeys(marked: ReadonlySet<string>): Set<string> {
    const counts = (key: string) => valueColumn !== ENTRY_COLUMN || explicitEntryUnits.has(key) || marked.has(key);
    const units = new Set([...standalone].filter(counts));
    for (const [parent, siblings] of children) {
      if (tableParents.has(parent) || [...siblings].some((key) => marked.has(key))) {
        units.delete(parent);
        for (const unit of siblings) if (counts(unit)) units.add(unit);
      } else {
        units.add(parent);
      }
    }
    return units;
  }
  const keysOf = (quote: string) => {
    const matching = linesQuoting(rows, quote);
    if (matching.some((row) => commonEntryRows.has(row))) return [COMMON_ENTRY_SCOPE];
    const keys = new Set(matching.filter((row) => !entryOverviews.has(row)).map(keyOf).filter(Boolean));
    if (valueColumn === FORM_COLUMN) {
      for (const row of matching) {
        // 예외나 다른 문장이 섞인 한 줄은 전체에 적용한다고 단정하지 않는다.
        if (/[,，;；]|[.!?]\s+\S|다만|제외|예외/.test(row.line)) continue;
        if (COMMON_FORM.test(row.line)) return [];
        const scope = /^(.+?)\s+(?:전체|공통)\s+(?:고용|채용|근로|근무)\s*형태(?:\s*[:：]|는|가)/.exec(row.line);
        if (scope && row.parent === `role:${JSON.stringify(scope[1])}`) {
          for (const child of children.get(row.parent) ?? []) keys.add(child);
        }
      }
    }
    return [...keys].sort();
  };
  function unitsFor(rawQuote: string, markValue?: string): string[] {
    // AI가 옮긴 글의 띄어쓰기가 원문과 달라도 같은 줄을 찾는다 (줄은 띄어쓰기를 하나로 줄여 둔다).
    // AI가 여러 줄을 한 인용으로 옮기기도 한다('모집분야: 영업' 줄과 '고용형태: 정규직' 줄). 줄마다 찾는다.
    const quote = valueColumn === ENTRY_COLUMN ? entryFieldLines(rawQuote) : rawQuote;
    const found = quote
      .split(/\r?\n/)
      .map(collapseSpace)
      .filter((part) => part !== "")
      .map(keysOf)
      .filter((keys) => keys.length > 0);
    if (found.length === 0) return [];
    // 줄마다 읽은 자리가 다르면 인용이 두 모집단위에 걸친 것이다. 어느 한쪽의 표기로 세지 않고 이 인용만의 자리로 둔다.
    const sameUnits = found.every((keys) => keys.join("\n") === found[0].join("\n"));
    if (sameUnits) return found[0];
    const ambiguous = ["여러 줄", collapseSpace(rawQuote)];
    if (valueColumn === ENTRY_COLUMN && markValue) ambiguous.push(sourceName, markValue);
    return [`role:${JSON.stringify(ambiguous)}`];
  }
  return { unitsFor, declaredKeys };
}

/**
 * 급여 판정에서 쓰는 대괄호 표제 읽기 (PR #29에서 더함). 급여 문장과 근무시간 문장이 같은 직무의 것인지 가릴 때만 쓴다.
 * 고용형태의 bracketUnitLookup과 따로 둔다. 급여 쪽은 칸 이름을 끝말로도 알아보고(PAY_SECTION_LABEL),
 * '모집분야: …' 줄이나 표의 머리 줄이 나오면 걸려 있던 대괄호 이름을 지운다.
 */
const PAY_SECTION_LABEL = new RegExp(
  "^(?:" +
    [
      // 칸 이름 그대로: 담당업무, 주요업무, 직무내용, 모집요강, 채용공고 …
      "(?:모집|채용|담당|수행|주요|직무|업무)(?:인원|업무|내용|요강|개요|공고)?",
      // 끝말로 알 수 있는 칸 이름: 근무조건, 지원자격, 우대사항, 전형절차, 접수방법, 제출서류, 복리후생, 고용형태, 급여 …
      ".*(?:조건|자격|요건|사항|절차|방법|서류|후생|형태|급여|보수|임금|연봉|시간|기간|일정|일시|안내|문의|혜택|소개|개요|요강|대상|전형|복지|처우|휴무|휴가|휴일|근무지|장소|위치|주소|연락처)",
      // 알림말
      "(?:공통|기타|참고|주의|유의|중요|필독|공지|알림|비고|필수|우대|급구|긴급|마감)",
    ].join("|") +
    ")$",
);

function payBracketRows(source: string) {
  let unit = "";
  let nameOnNextLine = false; // '[모집분야]'만 적힌 줄 다음 줄이 모집단위 이름이다
  return source.split(/\r?\n/).map((raw) => {
    const line = collapseSpace(raw);
    const heading = bracketHeading(line);
    if (heading) {
      const name = heading[1].replace(/\s/g, "");
      const rest = heading[2].trim();
      nameOnNextLine = false;
      if (ROLE_LABEL.test(name)) {
        unit = rest;
        nameOnNextLine = rest === "";
      } else if (!PAY_SECTION_LABEL.test(name)) {
        unit = collapseSpace(heading[1]);
      }
    } else if (ROLE_LABEL.test(line.split(/[:：]/, 1)[0].trim()) ||
      raw.split(/[|\t]/).some((cell) => ROLE_LABEL.test(cell.trim()))) {
      unit = "";
      nameOnNextLine = false;
    } else if (nameOnNextLine && line !== "") {
      unit = line;
      nameOnNextLine = false;
    }
    return { line, unit };
  });
}

// 경력 단계와 고용형태는 급여가 적용되는 직무 이름이 아니다.
const NON_ROLE_QUALIFIER = /^(?:(?:무기|기간제)?계약|비?정규|공무|임시|일용|파견|용역|도급|비?상근|전임|위촉|촉탁|별정|기간제|시간제|단시간|신입|신규|경력|인턴)직$/;
const INLINE_PAY_ROLE = /(?:^|[\s,;|/·])([가-힣A-Za-z0-9]+(?:직|팀|부문|분야))(?:\s*[:：]\s*|\s+)(?=근무|주\s*\d|급여|보수|월|연봉|시급|일급)/g;
const COMMON_HOURS = /^(?:\[공통\]|(?:전\s*직무|모든\s*직무|전사|전체)\s*공통|공통)\s*[:：]?\s*(?:주\s*\d|근무시간|근무조건)/;

function paySourceRows(source: string) {
  const { rowRoles } = locationRoleLookup(source, new Set(), true);
  let offset = 0;
  const rawLines = source.split("\n");
  return payBracketRows(source).map(({ line, unit }, index) => {
    const raw = rawLines[index];
    const start = offset;
    offset += raw.length + 1;
    const inline = [...raw.matchAll(INLINE_PAY_ROLE)].filter((m) => !NON_ROLE_QUALIFIER.test(m[1]))
      .map((m) => ({ name: m[1], start: start + m.index + m[0].indexOf(m[1]) }));
    const role = unit ? `role:${JSON.stringify(unit)}` : rowRoles[index];
    return { start, end: offset - 1, role, inline, common: COMMON_HOURS.test(line) };
  });
}

/** 줄바꿈과 공백까지 원문과 같은 인용의 각 출현 위치를 찾는다. 한 인용이 서로 다른 직무에 걸치면 시간을 확정하지 않는다. */
function payQuoteScope(text: string, rows: ReturnType<typeof paySourceRows>, quote: string) {
  const roles = new Set<string>();
  let commonHours = true;
  let rowIndex = 0;
  for (let at = text.indexOf(quote); at !== -1; at = text.indexOf(quote, at + quote.length)) {
    const end = at + quote.length;
    while (rowIndex < rows.length && rows[rowIndex].end <= at) rowIndex++;
    const occurrence = new Set<string>();
    for (let i = rowIndex; i < rows.length && rows[i].start < end; i++) {
      const row = rows[i];
      const from = Math.max(row.start, at), to = Math.min(row.end, end);
      const part = text.slice(from, to);
      if (!part.trim()) continue;
      commonHours &&= row.common;
      const inline = row.inline.filter((item, j) => item.start < to && (row.inline[j + 1]?.start ?? row.end) > from);
      if (!inline.length) occurrence.add(row.role);
      else if (inline.length === 1 && (row.inline.length === 1 || part.includes(inline[0].name))) {
        // 직무명 앞쪽에 다른 급여나 시간이 이미 적힌 인용은 한 직무의 것으로 볼 수 없다.
        if (/\d/.test(text.slice(from, inline[0].start))) return { workRoles: null, commonHours: false };
        occurrence.add(`role:${JSON.stringify(inline[0].name)}`);
      } else return { workRoles: null, commonHours: false };
    }
    if (occurrence.size !== 1 || occurrence.has("ambiguous")) return { workRoles: null, commonHours: false };
    for (const role of occurrence) roles.add(role);
  }
  const unknown = !roles.size || (roles.has("") && roles.size > 1);
  return { workRoles: unknown ? null : roles.has("") ? undefined : [...roles], commonHours: roles.size > 0 && commonHours };
}

function withPayRoles(marks: PayMark[], texts: SourceTexts): PayMark[] {
  return (["posting", "comparison"] as const).flatMap((source) => {
    const text = texts[source] ?? "";
    const rows = paySourceRows(text);
    return marks.filter((mark) => mark.sourceName === SOURCE_NAMES[source])
      .map((mark) => ({ ...mark, ...payQuoteScope(text, rows, mark.text) }));
  });
}

const EMPLOYMENT_UNITS_REASON =
  "고용형태가 모집단위마다 다르게 적혀 있습니다. 어느 형태가 지원할 모집단위에 적용되는지 공고만으로 확인할 수 없습니다.";
const EMPLOYMENT_UNITS_QUESTION = "제가 지원하는 모집단위의 고용형태는 무엇인가요?";

/**
 * 고용형태 표기는 같은 모집단위의 것끼리만 견준다 (기준 문서 4-2의 모집단위 원칙. 근무지와 같다).
 * 엔진이 표기끼리 견주어 ①이나 ②를 냈을 때 부른다.
 * - '모집분야: 영업' 아래의 '정규직'과 '모집분야: 개발' 아래의 '계약직'처럼, 이름이 붙은 모집단위가 둘 이상이고
 *   형태가 모집단위마다 다르면 어느 형태가 지원할 자리에 적용되는지 알 수 없다. ④로 두고 묻는다.
 *   '인턴'과 '계약직'처럼 한 자리라면 서로 맞는 표기여도, 모집단위가 다르면 같은 자리의 표기가 아니다(엔진의 ①을 쓰지 않는다).
 * - 한 모집단위 안의 표기끼리 어긋나면 그 표기들만 근거로 ②를 낸다.
 * - 제목처럼 모집단위 밖에 적힌 표기가 모든 모집단위와 어긋나면 엔진의 ②를 그대로 낸다.
 * - 이름이 붙은 모집단위가 없거나 하나뿐이면, 또는 모든 모집단위에 함께 적힌 형태가 있으면 엔진의 ①을 그대로 둔다.
 * 모집단위는 근무지와 같은 방법으로 읽는다('모집단위·모집분야·직무: …' 표제). 그런 표제가 없는 문장은
 * 대괄호 표제('[영업]', '[개발] 계약직')로 나눈 자리를 읽는다. 모집분야·고용형태 열이 있는 표에서는 행마다 자리를 읽는다.
 * 같은 줄('고용형태: 정규직')이 여러 모집단위에 똑같이 적혀 있으면 그 줄은 그것이 적힌 모집단위 모두의 표기다.
 * 모집단위 밖의 표기로 세지 않는다. 그렇게 세면 여섯 자리 가운데 네 자리가 정규직인 공고에서
 * '정규직이 나머지 모든 모집단위와 어긋난다'는 틀린 ②가 나온다 (실제 AI 호출에서 찾음. 11-22).
 */
/**
 * 표기(stated)를 그것이 적힌 모집단위마다 묶는다. 고용형태와 신입 조건이 함께 쓴다.
 * - byUnit: 모집단위마다 그 안에 적힌 표기. 같은 줄이 여러 모집단위에 똑같이 적혀 있으면 그 모두에 들어간다.
 * - outside: 제목과 모집단위 밖의 문장.
 * all은 AI가 옮긴 표기 전부다(값이 '표기없음'인 것도). 제목 줄을 알아보는 데 쓴다. valueColumn은 표에서 값이 적힌 열의 이름이다.
 */
function marksByUnit<Mark extends EntryMark | EmploymentMark>(
  stated: readonly Mark[],
  all: readonly PostingMark[],
  texts: SourceTexts,
  valueColumn: { test(name: string): boolean },
) {
  const unitLookup = (source: keyof SourceTexts) => {
    const original = texts[source] ?? "";
    const rows = valueColumn === ENTRY_COLUMN ? entryFieldLines(original) : original;
    const titles = all.filter((mark) => mark.sourceName === SOURCE_NAMES[source] && mark.where.endsWith("제목"));
    return bracketUnitLookup(rows, source, titles.map((mark) => mark.text), locationRoleLookup(rows, new Set()).rowRoles, valueColumn);
  };
  const units = new Map([
    [SOURCE_NAMES.posting, unitLookup("posting")],
    [SOURCE_NAMES.comparison, unitLookup("comparison")],
  ]);
  /** 이 표기가 적힌 모집단위들. 제목과 모집단위 밖의 문장은 빈 목록이다. */
  const unitsOf = (mark: Mark): string[] =>
    mark.where.endsWith("제목") ? [] : (units.get(mark.sourceName)?.unitsFor(mark.text, mark.value) ?? []);
  const byUnit = new Map<string, Mark[]>();
  const outside: Mark[] = [];
  const common: Mark[] = [];
  for (const mark of stated) {
    const units = unitsOf(mark);
    if (units.includes(COMMON_ENTRY_SCOPE)) {
      common.push(mark);
      outside.push(mark);
      continue;
    }
    if (units.length === 0) outside.push(mark);
    for (const unit of units) byUnit.set(unit, [...(byUnit.get(unit) ?? []), mark]);
  }
  const marked = new Set(byUnit.keys());
  const declaredKeys = new Set([...units.values()].flatMap((lookup) => [...lookup.declaredKeys(marked)]));
  return { byUnit, outside, common, unitsOf, declaredKeys };
}

const ENTRY_UNITS_REASON =
  "신입이 지원할 수 있는지가 모집단위마다 다르게 적혀 있습니다. 지원할 모집단위의 지원자격을 확인해 주세요.";
const ENTRY_UNITS_QUESTION = "제가 지원하는 모집단위는 신입도 지원할 수 있나요?";
/**
 * 칸 이름처럼 생긴 짧은 이름.
 * - 신입·경력을 나누는 열: '경력', '경력구분', '경력여부', '신입/경력', '신입·경력 구분', '경력 및 신입'
 * - '자격'·'요건'으로 끝나는 말: '지원자격', '참가자격', '채용요건'
 */
const ENTRY_HEADER =
  /^(?:경력(?:구분|여부)?|(?:신입(?:[/·ㆍ,]|및)?경력|경력(?:[/·ㆍ,]|및)?신입)(?:구분|여부)?)$|^[가-힣]{0,4}(?:자격|요건)$/;

/**
 * 표의 머리 칸 가운데 지원자격·경력 열을 알리는 이름인가. 띄어쓰기를 뺀 글자로 견준다.
 * 칸 이름처럼 생긴 것만 받는다.
 * - '경력', '지원자격', '응시자격', '자격요건' 같은 짧은 이름
 * - 잘 알려진 칸 이름(SECTION_WORDS)으로 이루어지고 '자격'·'요건'·'구분'·'경력'이 든 이름
 *   ('채용구분', '모집구분', '경력사항', 두 칸을 합친 '자격요건 및 우대사항')
 * 값이 든 칸('요양보호사 (자격증 소지자)', '경력직 회계')을 받으면, 칸 이름과 값을 한 줄씩 적은 공고가 표로 읽혀
 * 아래 줄의 '지원자격', '경력'이 서로 다른 모집단위가 된다 (#34 검토).
 */
const ENTRY_COLUMN = {
  test: (name: string): boolean => ENTRY_HEADER.test(name) || (isSectionLabel(name) && /자격|요건|구분|경력/.test(name)),
};

/** 쉼표 다음에 칸 이름과 콜론이 있을 때만 새 줄로 읽는다. 인용과 화면에 보여 주는 원문은 그대로 둔다. */
function entryFieldLines(text: string): string {
  return text.split(/\r?\n/).map((line) => {
    if (/[|\t]/.test(line)) return line;
    return line.replace(/[,，] *(?=(?:모집\s*(?:분야|단위|직무)|채용\s*분야|직무|지원\s*자격|자격\s*요건|필수\s*요건|경력(?:사항|요건)?|채용구분|모집구분)\s*[:：])/g, "\n");
  }).join("\n");
}

const ALL_ENTRY_ROLES = /^(?:모든|전체|전)(?:모집)?(?:직무|직종|분야|부문|단위|지원자)(?:의|에)?(?:공통)?/;

/** 공고에 명시된 공통 자격과, 여러 채용구분을 함께 적은 안내를 가른다. */
function sharedEntryScope(line: string, inCommon: boolean): "requirement" | "overview" | undefined {
  const heading = bracketHeading(line);
  const content = (heading?.[2] ?? line.replace(HEADING_BULLET, "")).trim().replace(/^\||\|$/g, "");
  const cells = content.split(/[:：|\t]/).map((cell) => cell.replace(/\s/g, ""));
  if (cells.length > 2) return;
  const label = (cells.length === 2 ? cells[0] : heading?.[1]?.replace(/\s/g, "") ?? "").replace(/[(（]필수[)）]$/, "");
  const explicitScope = ALL_ENTRY_ROLES.exec(label);
  if (!inCommon && !explicitScope) return;
  const field = label.slice(explicitScope?.[0].length ?? 0);
  if (field && !ENTRY_COLUMN.test(field) && !(heading && inCommon && /^(?:공통|공통사항)$/.test(field))) return;
  // 칸 이름 다음의 값만 본다. '(필수)'는 받아도 '(개발자 대상)'처럼 대상을 지정한 괄호는 받지 않는다.
  const value = cells.at(-1)!
    .replace(ALL_ENTRY_ROLES, "")
    .replace(/(?:[(（]필수[)）]|(?:이어야|여야)합니다|입니다)?[.!]?$/, "");
  if (/^(?:신입(?:사원)?(?:[·ㆍ／/+,，&]|또는|및|과)?경력(?:직|사원)?|경력(?:직|사원)?(?:[·ㆍ／/+,，&]|또는|및|과)?신입(?:사원)?)(?:채용|모집)?$/.test(value)) return "overview";
  if (!/신입|경력/.test(value) || /[()（）]|(?:신입|경력직|경력자)(?:은|는|의경우)/.test(value)) return;
  // 직무나 적용 대상을 새로 읽지 않는다. 경력 기간·자격·지원 표현만 남은 문장은
  // '경력 3년 이상인 분'과 '3년 이상 경력자'처럼 순서나 말투가 달라도 같은 범위다.
  const condition = /(?:신입사원|신입|경력직|경력자|경력|관련|유관|해당|동종|분야|실무|직무|근무|업무|최소|최대|이상|이하|이내|미만|초과|[0-9]+(?:[.,][0-9]+)?|개월|년|총|연차|무관|불문|필수|필요|보유|소지|지원|가능|불가|경험|없어도|부터|까지|또는|및|[·/]|(?<=\d|년|개월)[~～∼–—-](?=\d))/g;
  const wording = /(?:가진|가지신|가지고|지닌|지니신|소유한|갖고|이어야합니다|여야합니다|이신분|이신|있는|있으신|있어야|갖추신|갖춘|하신|하는|한분|인분|인자|입니다|합니다|됩니다|은|는|이|가|을|를|의|자|분|만)/g;
  return value.replace(condition, " ").split(/\s+/).every((part) => part.replace(wording, "") === "") ? "requirement" : undefined;
}

/**
 * 신입 조건의 표기도 같은 모집단위의 것끼리만 견준다 (모집단위 원칙. 근무지·고용형태와 같다).
 * 엔진이 표기끼리 견주어 ②를 냈을 때 부른다.
 * - '모집분야: 영업' 아래의 '신입 지원 가능'과 '모집분야: 물류' 아래의 '경력 2년 이상'은 자리마다 요건이 다른 것이지
 *   공고가 말을 바꾼 것이 아니다. ④로 두고 지원할 모집단위의 요건을 묻는다.
 * - 한 모집단위 안의 표기끼리 어긋나면 그 표기들만 근거로 ②를 낸다.
 * - 제목이나 '채용구분: 신입'처럼 모집단위 밖에 적힌 표기가 모든 모집단위와 어긋나면 엔진의 ②를 그대로 낸다.
 * - 이름이 붙은 모집단위가 없거나 하나뿐이면 엔진의 ②를 그대로 둔다
 *   (직급마다 경력을 요구하는 줄을 모집단위 표제 없이 적은 공고는 전과 같다).
 */
function entryWithinUnits(marks: EntryMark[], texts: SourceTexts, verdict: Verdict): Verdict {
  const stated = marks.filter((mark) => mark.value !== "표기없음");
  const { byUnit, outside, common, declaredKeys } = marksByUnit(stated, marks, texts, ENTRY_COLUMN);
  // 원문이 공통이라고 밝힌 자격은 같은 게시본의 어느 직무에도 적용된다.
  // 공통 제목만 있는 경우에는 아래에서 모든 직무와 어긋나는지 따로 확인한다.
  for (const shared of common) {
    for (const mark of stated) {
      if (mark === shared || mark.sourceName !== shared.sourceName) continue;
      const pair = judgeEntry([mark, shared]);
      if (pair.code === "CONFLICT") return pair;
    }
  }
  const named = new Set([...byUnit.keys(), ...declaredKeys]);
  if (named.size < 2) return verdict;
  for (const unit of named) {
    const within = judgeEntry(byUnit.get(unit) ?? []);
    if (within.code === "CONFLICT") return within;
  }
  if (outside.length > 0 && [...named].every((unit) => judgeEntry([...outside, ...(byUnit.get(unit) ?? [])]).code === "CONFLICT")) {
    return verdict;
  }
  return {
    condition: "entry",
    code: "NO_EVIDENCE",
    headline: "지원할 모집단위의 신입 지원 여부를 확인해야 해요",
    reason: named.size > byUnit.size
      ? "경력 요건이 적혀 있지 않은 모집단위가 있습니다. 지원할 자리에도 경력이 필요한지 확인해 주세요."
      : ENTRY_UNITS_REASON,
    evidence: stated.map(postingEvidence),
    questions: [ENTRY_UNITS_QUESTION],
    aiWritten: [],
  };
}

/**
 * 엔진이 '표기끼리 맞지 않는다'고 본 판정인가: 어긋난다(②), 또는 같은 시점의 형태인지 알 수 없다
 * ('무기계약직'과 '계약직'·'인턴'이 따로 적힌 ④).
 */
function apart(verdict: Verdict): boolean {
  return verdict.code === "CONFLICT" || verdict.headline === STAGE_HEADLINE;
}

function employmentWithinUnits(marks: EmploymentMark[], texts: SourceTexts, verdict: Verdict): Verdict {
  const stated = marks.filter((mark) => mark.value !== "표기없음");
  const { byUnit, outside, unitsOf, declaredKeys } = marksByUnit(stated, marks, texts, FORM_COLUMN);
  const specificIndefinite = verdict.code === "CONFIRMED" && stated.some((mark) => mark.value === "정규직")
    && stated.some((mark) => mark.value === "무기계약직") && !outside.some((mark) => mark.value === "무기계약직");
  const named = specificIndefinite ? [...new Set([...byUnit.keys(), ...declaredKeys])] : [...byUnit.keys()];
  if (named.length < 2) return verdict;
  if (apart(verdict)) {
    // 한 모집단위 안에서 맞지 않는 표기가 있으면 그 표기들만 근거로 알린다. 어긋나는 것(②)을 먼저 본다.
    const withins = named.map((unit) => judgeEmployment(byUnit.get(unit) ?? []));
    const within = withins.find((item) => item.code === "CONFLICT");
    if (within) return within;
    // 제목처럼 모집단위 밖에 적힌 표기가 모든 모집단위의 표기와 어긋나면, 어느 모집단위에 지원해도 어긋난다.
    // 엔진의 ②를 그대로 낸다 (근무지의 '제목의 지역이 근무지 목록 어디와도 다르면 ②'와 같다).
    // 모든 모집단위에서 엔진과 같은 종류의 판정(모두 ②, 또는 모두 '입사할 때의 형태를 모름')이 나올 때만 엔진의 판정을 낸다.
    // 한 모집단위와는 ②, 다른 모집단위와는 ④로 섞이면 '어느 모집단위에 지원해도 어긋난다'가 아니다. 아래의 ④로 보낸다.
    if (
      outside.length > 0 &&
      named.every((unit) => {
        const joined = judgeEmployment([...outside, ...(byUnit.get(unit) ?? [])]);
        return apart(joined) && joined.code === verdict.code;
      })
    ) {
      return verdict;
    }
    const stage = withins.find(apart);
    if (stage) return stage;
  } else {
    // 엔진의 ①: 모든 모집단위에 함께 적힌 형태가 하나라도 있으면 그대로 둔다 (한 모집단위에만 서로 맞는 줄이 더 있어도 된다.
    // 공고 끝의 공통 조건 줄은 마지막 모집단위에 붙어 읽힌다). 함께 적힌 형태가 없으면(영업은 인턴, 개발은 계약직) 같은 자리의 표기가 아니다.
    const formsOf = (unit: string) => new Set([...outside, ...(byUnit.get(unit) ?? [])].map((mark) => mark.value));
    // 엔진이 '정규직'과 '무기계약직'을 한 자리의 표기로 보아 첫 줄을 '무기계약직'으로 낸 ①은, '무기계약직'이 모든 모집단위에
    // (또는 제목처럼 모집단위 밖에) 적혀 있을 때만 그대로 둔다. 한 모집단위에만 적혀 있으면 다른 모집단위에 지원하는
    // 사람에게 틀린 안내가 된다. 아래의 '모집단위마다 다르다'(④)로 보낸다 (#35 네 번째 검토).
    const has = (value: string) => stated.some((mark) => mark.value === value);
    const indefiniteInSomeUnitsOnly =
      has("정규직") &&
      has("무기계약직") &&
      !outside.some((mark) => mark.value === "무기계약직") &&
      !named.every((unit) => formsOf(unit).has("무기계약직"));
    const [firstForms, ...restForms] = named.map(formsOf);
    if (!indefiniteInSomeUnitsOnly && [...firstForms].some((form) => restForms.every((forms) => forms.has(form)))) {
      const conversions = marks.filter((mark) => mark.conversion !== undefined);
      const answers = named.map((unit) => conversions.filter((mark) => {
        // 제목처럼 모집단위 밖에 적힌 전환 안내는 모든 모집단위에 함께 걸린다.
        const units = unitsOf(mark);
        return units.includes(unit) || units.length === 0;
      }).map((mark) => mark.conversion));
      const signatures = answers.map((items) => [...new Set(items)].sort().join("|"));
      if (new Set(signatures).size === 1) return verdict;

      const formOnly = judgeEmployment(stated.map((mark) => ({ ...mark, conversion: undefined })));
      return {
        ...formOnly,
        headline: `${formOnly.headline} · 지원할 모집단위의 전환 여부를 확인해야 해요`,
        reason: formOnly.reason + " 정규직 전환에 관한 안내가 모든 모집단위에 똑같이 적용되는지 확인할 수 없습니다.",
        questions: ["제가 지원하는 모집단위에서 정규직으로 전환할 수 있나요?"],
      };
    }
  }
  return {
    condition: "employment",
    code: "NO_EVIDENCE",
    headline: "지원할 모집단위의 고용형태를 확인해야 해요",
    reason: EMPLOYMENT_UNITS_REASON,
    evidence: stated.map(postingEvidence),
    questions: [EMPLOYMENT_UNITS_QUESTION],
    aiWritten: [],
  };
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
    if (othersVerdict.code === "CONFLICT") {
      return { verdict: unprovenConflict(others, othersVerdict) ?? othersVerdict, dropped };
    }
    // 제목의 지역이 근무지 목록의 어느 곳과도 다르면 ②다 (11-21 통화).
    const bySource = groupBy([...list.marks], (mark) => mark.sourceName);
    for (const [source, titles] of groupBy(others.filter(isTitleMark), (mark) => mark.sourceName)) {
      const apart = titleApartFromList(titles, bySource.get(source) ?? [...list.marks]);
      if (apart) return { verdict: apart, dropped };
    }

    const listed = list.places;
    const places = [...listed.slice(0, -1), withDirection(listed[listed.length - 1])].join(", ");
    const where = list.acrossLines ? "공고의 근무지에" : "공고의 근무지 문장 하나에";
    return {
      verdict: {
        condition: "location",
        code: "NO_EVIDENCE",
        reason: `${where} 지역이 여러 곳 적혀 있습니다(${listed.join(", ")}). 이 가운데 어디에서 일하게 되는지는 공고만으로 알 수 없습니다.`,
        evidence: marks.map(postingEvidence),
        questions: [
          `근무지가 ${places} 적혀 있는데, 제가 지원하는 자리는 어디에서 일하게 되나요?`,
          "제가 지원하는 직무는 근무지를 선택할 수 있나요, 아니면 합격 후 배정되나요?",
        ],
        aiWritten: [],
        headline: `${listed.join("·")} · 지원할 자리의 근무지를 확인해야 해요`,
      },
      dropped,
    };
  }

  const engineVerdict = judgeLocation(marks, facts);
  // 불일치(②)는 가장 먼저 알린다. 아래의 두 검사는 ②를 가리지 않는다.
  // 다만 어긋난 문장에 상대 쪽 지역이 글자로 적혀 있으면 AI가 그 문장을 다 읽지 못한 것일 수 있어 ④로 둔다.
  if (engineVerdict.code === "CONFLICT") {
    return { verdict: unprovenConflict(marks, engineVerdict) ?? engineVerdict, dropped };
  }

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
    // 시·도 이름이 하나뿐이어도 '서울 강남구 또는 송파구'처럼 시·군·구가 나열돼 있으면 한 곳이 아니다.
    const sidos = severalSidosWritten(marks);
    const written = sidos ?? severalDistrictsWritten(marks);
    if (written) {
      const unit = sidos ? "시·도" : "시·군·구";
      return {
        verdict: {
          condition: "location",
          code: "NO_EVIDENCE",
          reason: `공고의 근무지 문장에 ${unit} 이름이 여러 개 적혀 있습니다(${written.join(", ")}). 일하는 곳이 한 곳인지 확인할 수 없어 확정하지 않았습니다. 아래 문장을 직접 확인해 주세요.`,
          // 무엇과 견주다 멈췄는지 보이게, 엔진이 본 근거(공고 문장과 공식 주소)를 그대로 둔다.
          evidence: unreadPlace ? marks.map(postingEvidence) : engineVerdict.evidence,
          questions: [`근무지 문장에 적힌 ${written.join(", ")} 가운데 실제로 일하는 곳은 어디인가요?`],
          aiWritten: [],
          headline: "근무지를 확인해야 해요",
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
        headline: "근무지를 확인해야 해요",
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
  for (const { name, sido } of sidoMentions(text)) {
    if (seen.includes(sido)) continue;
    seen.push(sido);
    written.push(name);
  }
  return written;
}

/** 문장에 적힌 시·도 이름 하나. sido는 지금의 시·도, end는 이름이 끝나는 글자 자리(조사는 들지 않는다). */
interface SidoMention {
  name: string;
  sido: string;
  end: number;
}

/** 문장에 글자로 적힌 시·도 이름을 적힌 자리와 함께 모두 돌려준다 (같은 시·도가 여러 번 나오면 여러 번). 세는 법은 sidosWrittenIn과 같다. */
function sidoMentions(text: string): SidoMention[] {
  const mentions: SidoMention[] = [];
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
    mentions.push({ name, sido: currentSido(sido), end: match.index + name.length });
  }
  return mentions;
}

/** 주소 바로 뒤 '(제외)'는 그 주소에만 적용한다. '(본사)'·'(주차 제외)'와 원문 근거는 그대로 둔다. */
function withoutExcludedPlaces(line: string): string {
  if (!line.includes("제외")) return line;
  return line.replace(/(?:[가-힣]+\s+){0,2}[가-힣]+\s*[(（]\s*제외\s*[)）]/g, (match) => {
    const words = match.slice(0, match.search(/[(（]/)).trim().split(/\s+/);
    const last = words.pop()!;
    if (!districtInItem(last) && normalizeSido(last) === undefined) return match;
    while (words.length && (CITY_NAMES.has(words.at(-1)!) || normalizeSido(words.at(-1)!) !== undefined)) words.pop();
    return words.join(" ");
  });
}

/**
 * 이 표기가 든 원문의 문장 전체 (모르면 AI가 옮긴 글).
 * AI가 옮긴 글은 원문에 글자 그대로 있으면 받으므로, '근무지: 서울, 부산, 대구' 줄에서 '근무지: 서울, 부산'까지만 옮길 수 있다.
 * '이 문장에 다른 지역도 적혀 있는지'를 보는 검사는 문장 끝까지 찾아야 뒷부분을 놓치지 않는다 (검토에서 찾음. 11-22).
 * 줄 전체가 아니라 옮긴 글이 든 문장만 본다. 한 줄에 '교육은 서울 …에서 진행합니다. 이후 부산 …에서 근무합니다.'처럼
 * 두 문장이 있고 AI가 뒤 문장만 옮겼으면, 앞 문장의 교육 장소까지 세지 않는다.
 */
function lineOf(mark: LocationMark): string {
  const line = "sourceLine" in mark && typeof mark.sourceLine === "string" ? mark.sourceLine : mark.text;
  const quote = collapseSpace(mark.text);
  const sentences = line.split(/(?<=[.!?])\s+/).filter((sentence) => sentence.includes(quote));
  if (sentences.length === 1) return sentences[0];
  if (sentences.length > 1) {
    const workplaces = sentences.filter(statesWorkplace);
    return workplaces.length ? workplaces.join(" ") : quote;
  }
  // 두 문장에 걸친 인용은 인용한 범위의 양 끝 문장까지 보존한다.
  const at = line.indexOf(quote);
  if (at === -1) return quote;
  const ends = [...line.matchAll(/[.!?]\s+/g)].map((match) => match.index + match[0].length);
  const start = Math.max(0, ...ends.filter((end) => end <= at));
  const stop = ends.find((end) => end >= at + quote.length) ?? line.length;
  return line.slice(start, stop).trim();
}

/** 근무지 문장 가운데 시·도 이름이 둘 이상 적힌 첫 문장의 시·도 이름들. 없으면 undefined. */
function severalSidosWritten(marks: LocationMark[]): string[] | undefined {
  for (const mark of marks) {
    const written = sidosWrittenIn(withoutExcludedPlaces(lineOf(mark)));
    if (written.length >= 2) return written;
  }
  return undefined;
}

/** 시·군·구 이름처럼 '구·군'으로 끝나지만 지역 이름이 아닌 말 */
const NOT_A_DISTRICT = new Set([
  "지역구", "선거구", "출구", "입구", "연구", "기구", "지구", "가구", "인구", "요구", "문구", "도구", "항구", "영구", "친구", "복구", "누구",
  "출입구", "비상구", "창구", "완구", "침구", "공구", "용구", "야구", "축구", "농구", "배구", "탁구", "당구", "족구", "피구",
  "해군", "공군", "육군", "국군", "장군",
  // 공고에 흔한 말 (11-22에 '근무지: 서울 강남구, 직군: 개발'이 '강남구, 직군'으로 읽히는 것을 찾았다)
  "청구", "추구", "탐구", "촉구", "강구", "직군", "직무군", "직종군", "제품군", "상품군", "고객군", "사업군", "산업군", "후보군", "대상군",
  "환자군", "대조군", "실험군", "위험군", "고위험군", "저위험군", "질환군", "취약군", "연령군", "직업군",
]);

/**
 * 나열하는 말(또는, 및, 쉼표, 빗금 등) 바로 뒤에 적힌 시·군·구 이름. 앞에 시·도나 시 이름이 한두 개 붙어 있어도 된다
 * ('또는 송파구', '및 서울 송파구', '또는 경기 성남시 수정구'). 주소 뒤의 '5층', '도보 5분' 같은 말은 걸리지 않는다.
 * '시'로 끝나는 말은 '희망시', '출장시', '합격시'처럼 '~할 때'를 뜻하는 말이 끝없이 많다. 낱말 목록으로 거르지 않고,
 * 현존 법정동코드에 있는 시 이름만 센다.
 */
const DISTRICT_SEPARATOR = /또는|혹은|그리고|및|이나|(?<=[구군시](?:\s*\([^()]*\)|\s+(?:본사|지사|지점))?)(?:와|과)|[,/·ㆍ]/;
const DISTRICT_AT_START = /^([가-힣]{1,5}(?:구|군|시))(?=청|(?:에서|에|으로|로|의|은|는|이|가|을|를|과|와|도)?(?:[^가-힣]|$))/;

/** 같은 자리의 것을 잇는 말. 쉼표·빗금·가운뎃점은 칸과 칸을 나누기도 한다('본사: 서울 송파구 / 근무지: 서울 강남구'). */
const JOINS_ALTERNATIVES = /^(?:또는|혹은|그리고|및|이나|와|과)$/;

/**
 * 나열의 첫 항목 끝에 적힌 지명. 첫 항목은 지명 앞에 다른 말이 붙어 있을 수 있다
 * ('근무지는 송파구', '합격자는 서울 송파구', '입사 후에는 경기 성남시 분당구').
 * 끝의 낱말 1~3개를 지명으로 읽어 보고, 읽힌 이름이 마지막 낱말일 때만 그 낱말들을 돌려준다.
 */
function districtAtEnd(head: string): string | undefined {
  const words = head.split(/\s+/);
  for (let take = Math.min(3, words.length); take >= 1; take -= 1) {
    const tail = words.slice(-take).join(" ");
    if (districtInItem(tail)?.name === words[words.length - 1]) return tail;
  }
  return undefined;
}

/** 항목의 처음부터 시·도와 시 이름만 건너뛴다. '수원시 영통구'는 한 곳이다. */
function districtInItem(item: string) {
  let rest = item.trimStart();
  const upper: string[] = [];
  let result: { name: string; upper: string[] } | undefined;
  for (let depth = 0; depth <= 2; depth++) {
    const name = DISTRICT_AT_START.exec(rest)?.[1];
    // '임상연구', '시장연구'처럼 '연구'로 끝나는 말도 지명이 아니다(그렇게 끝나는 구 이름은 없다).
    if (name && !NOT_A_DISTRICT.has(name) && !/(?:연구|기구|가구)$/.test(name) && (!name.endsWith("시") || CITY_NAMES.has(name))) {
      result = { name, upper: [...upper] };
    }
    const prefix = /^([가-힣]+)\s+/.exec(rest);
    if (!prefix || (normalizeSido(prefix[1]) === undefined && !CITY_NAMES.has(prefix[1]))) break;
    upper.push(prefix[1]);
    rest = rest.slice(prefix[0].length);
  }
  return result;
}

/**
 * 근무지 문장 가운데 시·군·구 이름이 둘 이상 나열된 첫 문장의 이름들 (AI가 읽은 이름 + 나열된 다른 이름). 없으면 undefined.
 * 시·도 이름이 하나뿐이어도 '서울 강남구 또는 송파구'는 두 곳이다. AI가 강남구만 답하면 공식 주소와 견주어 ①이 나올 수 있다.
 * AI가 읽은 이름과 다른 이름이 나열하는 말 뒤에 적혀 있을 때만 센다. '경기 성남시 분당구'처럼 이어 적은 시와 구는 한 곳이다.
 */
function severalDistrictsWritten(marks: LocationMark[]): string[] | undefined {
  for (const mark of marks) {
    const own = (mark.sigungu ?? "").split(/\s+/).filter(Boolean);
    if (own.length === 0) continue;
    const others: string[] = [];
    const items = withoutExcludedPlaces(lineOf(mark)).split(/(?<=[.!?])\s+/).flatMap((sentence) => {
      // 나누기 전에 문장 앞의 글머리표와 근무지 칸 이름을 지운다 ('- 근무지: ', '[근무지] ', '· 근무 위치: ').
      // 가운뎃점 글머리표는 나열하는 말이기도 해서, 먼저 지우지 않으면 칸 이름이 붙은 첫 지명을 읽지 못한다.
      const listed = sentence.replace(LINE_BULLET, "").replace(WORKPLACE_LABEL, "");
      const [first, ...rest] = listed.split(DISTRICT_SEPARATOR);
      if (!rest.length) return [];
      // 나열의 첫 지명도 후보가 된다. 지점 표기를 빼고 구·군·시 이름으로 끝나는 항목만 받는다.
      const head = first.trim().replace(/\s*(?:\([^()]*\)|\s(?:본사|지사|지점))$/, "").trim();
      if (!/[구군시]$/.test(head)) return rest;
      // 처음부터 읽어 지명이 나오지 않으면 끝에서부터 읽는다 ('근무지는 송파구 또는 …', '합격자는 송파구와 …').
      // 두 가지가 모두 맞을 때만 그렇게 한다.
      // - '또는'·'와'처럼 같은 자리의 것을 잇는 말 앞이다. 쉼표나 빗금 앞의 지명은 다른 칸의 것일 수 있다
      //   ('면접 장소는 서울 송파구, 근무지는 서울 강남구입니다').
      // - 나열의 짝(바로 뒤 항목)도 지명으로 읽힌다. '고위험군 및 취약계층', '서울 송파구 또는 온라인으로'는 지명의 나열이 아니다.
      const joined = JOINS_ALTERNATIVES.test(DISTRICT_SEPARATOR.exec(listed)?.[0] ?? "");
      const atEnd = !districtInItem(head) && joined && districtInItem(rest[0]) ? districtAtEnd(head) : undefined;
      return [atEnd ?? head, ...rest];
    });
    for (const item of items) {
      const place = districtInItem(item);
      if (!place) continue;
      const { name, upper } = place;
      if (normalizeSido(name) !== undefined) continue;
      const city = upper.find((word) => CITY_NAMES.has(word) && normalizeSido(word) === undefined);
      const ownCity = own.find((word) => CITY_NAMES.has(word));
      // AI가 구만 옮겼을 때 원문의 상위 시는 같은 주소를 자세히 적은 것이다.
      const otherCity = city && ownCity && city !== ownCity;
      if (own.includes(name) && !otherCity) continue;
      const shown = otherCity && own.includes(name) ? city + " " + name : name;
      if (!others.includes(shown)) others.push(shown);
    }
    if (others.length) return [own[own.length - 1], ...others];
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

function groupBy<T>(marks: T[], key: (mark: T) => string): Map<string, T[]> {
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
): { places: string[]; marks: Set<LocatedMark>; acrossLines: boolean } | undefined {
  const listed = new Set<LocatedMark>();
  for (const sentence of groupBy(marks, sentenceKey).values()) {
    if (pointApart(sentence)) sentence.forEach((mark) => listed.add(mark));
  }
  let acrossLines = false;
  const rest = marks.filter((mark) => !listed.has(mark));
  for (const field of groupBy(rest, fieldKey).values()) {
    // 곳만 적은 줄이 없으면(모두 근무지라고 말하는 문장이면) 목록이 아니다.
    const stating = field.filter((mark) => mark.inWorkplaceCell || statesWorkplace(mark.sourceLine));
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

/** 제목 칸의 표기인지. AI가 '근무지: …' 줄을 제목으로 분류한 것은 제목으로 보지 않는다. */
function isTitleMark(mark: LocationMark): boolean {
  return mark.where.endsWith("제목") && !/^근무(?:지|\s*장소|처)\s*[:：]/.test(mark.text);
}

/** 2026-07-01에 생긴 시·도(전남광주통합특별시)의 줄임 이름. 공공기관 채용정보의 근무지 칸에 이렇게 적힌다. */
const MERGED_SIDO = "전남광주";

/** '전남광주'가 붙어 적힌 문장에서 시·군·구 없이 그 이름(또는 그 반쪽인 '전남'·'광주')만 읽은 표기인지 */
function readsMergedSidoOnly(mark: LocationMark): boolean {
  if (!mark.text.includes(MERGED_SIDO) || mark.sigungu?.trim()) return false;
  const sido = mark.sido === undefined ? undefined : normalizeSido(mark.sido);
  return sido === "전남" || sido === "광주" || sido === MERGED_SIDO;
}

/**
 * 한 낱말 '전남광주'를 AI가 '전남'과 '광주' 두 곳으로 나눠 답한 것을 한 곳으로 합친다.
 * 실제 공고 30건 가운데 4건이 근무지를 '전남광주'라고 적었고, AI는 그때마다 둘로 나눠 답했다.
 * 그대로 두면 목록의 곳 수가 하나 늘고, 광주의 공식 사업장과 견줄 때 '전남은 목록에 없다'는 틀린 이유가 나온다.
 * 같은 문장에서 나온 표기이고, 시·군·구가 없고, 문장에 '전남광주'가 붙어 적혀 있을 때만 합친다.
 * '전남, 광주'처럼 따로 적은 두 이름과 '전남광주 나주시'처럼 시·군·구가 붙은 표기는 그대로 둔다.
 */
function mergeSplitSidoName(marks: LocationMark[]): LocationMark[] {
  const kept = new Set<string>(); // 이미 한 곳으로 남긴 문장
  const result: LocationMark[] = [];
  for (const mark of marks) {
    if (!readsMergedSidoOnly(mark)) {
      result.push(mark);
      continue;
    }
    const sentence = JSON.stringify([mark.sourceName, mark.text]);
    if (kept.has(sentence)) continue;
    kept.add(sentence);
    result.push({ ...mark, sido: MERGED_SIDO });
  }
  return result;
}

/**
 * 제목이 채용설명회·박람회·상담회를 알리는 글이면, 거기 적힌 지역은 행사 장소일 수 있어 근무지 표기로 쓰지 않는다.
 * 괄호 안에 덧붙인 행사 안내('[대구] 영업관리 채용 (온라인 채용설명회 별도 진행)')는 제목을 행사 알림으로 만들지 않는다.
 */
function isEventPlaceTitle(mark: LocationMark): boolean {
  return isTitleMark(mark) && /설명회|박람회|상담회/.test(mark.text.replace(/\([^()]*\)/g, " "));
}

/** '불가' 뒤에 사람이나 경우를 가리키는 말이 오면 지역을 빼는 말이 아니다 ('부산 근무 불가자', '근무 불가 시'). */
const NOT_A_PERSON_OR_CASE = "(?!\\s*(?:자|시|한|할|하신))";

/**
 * 지역 이름 바로 뒤에 오면 '그곳이 아니다'라는 말 ('서울 아님', '서울 근무는 불가', '서울 지역은 제외').
 * 이름과 이 말 사이에는 '지역', '근무'와 조사만 올 수 있다. 다른 말이 끼면 그 지역을 빼는 말로 읽지 않는다.
 * '부산 해운대구 (기숙사 없음)', '부산 해운대구 주차 불가'의 '없음'·'불가'는 부산을 빼는 말이 아니다.
 * '부산 근무 불가피'의 '불가'도 아니다. 그 지역에서 꼭 일한다는 말이다.
 * 빼는 말인지 알 수 없으면 그 지역이 적힌 것으로 센다. 틀린 ②보다 ④가 낫기 때문이다.
 */
const RULED_OUT = new RegExp(
  "^\\s*(?:지역\\s*)?(?:근무\\s*)?(?:은|는|이|가|도)?\\s*(?:근무\\s*(?:은|는|가)?\\s*)?" +
    `(?:아님|아닙니다|아니며|아니고|아니라|제외|불가능${NOT_A_PERSON_OR_CASE}|불가(?![능피])${NOT_A_PERSON_OR_CASE}|없음|없습니다|안\\s*됨|안\\s*됩니다)`,
);

/**
 * 다른 시·군·구 이름의 끝부분과 글자가 같은 이름. '남양주시'에 '양주시'가, '달서구'에 '서구'가 적힌 것은 아니다.
 * 이 표에 있는 긴 이름의 끝부분으로 적혔을 때만 '적혀 있지 않다'고 본다. 그 밖에는 붙여 적었어도 적힌 것으로 센다
 * ('서울시강남구', '송파구및강남구').
 */
const INSIDE_LONGER_NAME: Record<string, readonly string[]> = {
  양주시: ["남양주시"],
  동구: ["강동구", "성동구", "남동구", "일산동구"],
  서구: ["강서구", "달서구", "일산서구"],
  남구: ["강남구", "동남구"],
  북구: ["강북구", "성북구", "서북구"],
};

/** text의 at 자리에 적힌 name이 더 긴 다른 이름의 끝부분인가 */
function isInsideLongerName(text: string, name: string, at: number): boolean {
  const upToName = text.slice(0, at + name.length);
  return (INSIDE_LONGER_NAME[name] ?? []).some((longer) => upToName.endsWith(longer));
}

/**
 * 문장(text)에 다른 문장의 지역(other)이 글자로 적혀 있으면 그 이름을 돌려준다. 없으면 undefined.
 * own은 AI가 이 문장에서 읽은 지역이다. own과 같은 이름은 이 문장 자신의 지역이라 세지 않는다.
 * - 시·도가 서로 다르면 other의 시·도 이름을 찾는다 ('서울 강남구 또는 부산 해운대구'의 부산).
 * - 시·도가 같으면 other의 시·군, 구 이름을 찾는다 ('서울 강남구 또는 송파구'의 송파구).
 * - 이 문장의 시·도를 모르면(시·도 없이 '송파구 또는 강남구'라고만 적은 문장) 시·도 이름과 시·군, 구 이름을 모두 찾는다.
 *   시·도가 다른지 알 수 없기 때문이다.
 * - '(서울 아님)'처럼 그곳이 아니라고 적힌 이름은 세지 않는다.
 * - '남양주시' 안의 '양주시'처럼 다른 이름의 끝부분으로 적힌 글자는 세지 않는다.
 */
function placeWrittenIn(line: string, other: Region, own: Region): string | undefined {
  const text = withoutExcludedPlaces(line);
  const otherSido = other.sido === undefined ? undefined : currentSido(other.sido);
  const ownSido = own.sido === undefined ? undefined : currentSido(own.sido);
  if (otherSido !== undefined && otherSido !== ownSido) {
    const mention = sidoMentions(text).find(
      (item) => item.sido === otherSido && !RULED_OUT.test(text.slice(item.end)),
    );
    // 두 문장의 시·도가 서로 다른 것이 분명하면 시·군, 구 이름은 보지 않는다 ('서울 중구'와 '부산 중구'는 다른 곳이다).
    if (mention !== undefined || ownSido !== undefined) return mention?.name;
  }
  for (const [name, mine] of [[other.gu, own.gu], [other.city, own.city]]) {
    if (name === undefined || name === mine) continue;
    for (let at = text.indexOf(name); at !== -1; at = text.indexOf(name, at + name.length)) {
      if (isInsideLongerName(text, name, at)) continue;
      if (!RULED_OUT.test(text.slice(at + name.length))) return name;
    }
  }
  return undefined;
}

/**
 * 엔진이 공고 안의 문장끼리 지역이 다르다고 본 불일치(②)가, AI가 한 문장의 지역을 다 읽지 못해 생긴 것일 수 있으면
 * ②로 확정하지 않고 ④로 둔다 (11-21 통화). 그런 경우가 아니면 undefined를 돌려준다(②를 그대로 둔다).
 *
 * 어긋난 두 문장 가운데 한 문장에 상대 쪽 지역 이름이 글자로 적혀 있으면 두 문장에 겹치는 곳이 있을 수 있다
 * (제목 [부산], 근무지 '서울 강남구 또는 부산 해운대구'를 AI가 서울 강남구로만 답한 경우).
 * - 어긋난 쌍 가운데 하나라도 그런 겹침이 없으면 ②다.
 * - '부산 해운대구 (서울 아님)'처럼 그곳이 아니라고 적힌 이름은 겹침으로 세지 않는다. ②다.
 * - 공식 주소로 가른 불일치(문장끼리 어긋난 쌍이 없음)는 건드리지 않는다.
 * - 통근 설명('서울 강남역에서 20분')의 시·도도 겹침으로 센다. 코드가 후보와 가르지 못하기 때문이다 (한계: 놓치는 ②).
 */
function unprovenConflict(marks: LocationMark[], conflict: Verdict): Verdict | undefined {
  const read = marks.flatMap((mark) => {
    const region = readableRegion(mark);
    return region ? [{ mark, region }] : [];
  });
  const shared: string[] = [];
  for (let i = 0; i < read.length; i += 1) {
    for (let j = i + 1; j < read.length; j += 1) {
      const [a, b] = [read[i], read[j]];
      if (compareRegions(a.region, b.region).relation !== "different") continue;
      const name =
        placeWrittenIn(lineOf(a.mark), b.region, a.region) ?? placeWrittenIn(lineOf(b.mark), a.region, b.region);
      if (name === undefined) return undefined;
      if (!shared.includes(name)) shared.push(name);
    }
  }
  if (shared.length === 0) return undefined;
  return {
    condition: "location",
    code: "NO_EVIDENCE",
    reason: `공고의 근무지 문장에 다른 문장의 지역(${shared.join(", ")})도 함께 적혀 있습니다. AI가 그 문장의 지역을 모두 읽었는지 확인할 수 없어 불일치로 확정하지 않았습니다. 아래 문장을 직접 확인해 주세요.`,
    evidence: conflict.evidence,
    questions: ["공고에 여러 지역이 적혀 있는데, 제가 지원하는 자리의 실제 근무지는 어디인가요?"],
    aiWritten: [],
    headline: "근무지를 확인해야 해요",
  };
}

/** 목록이 다른 곳도 있을 수 있다고 적은 말 ('서울, 부산 등', '서울 외 2곳', '전국'). '영등포구'의 '등'은 아니다. */
const OPEN_LIST = /등(?=[\s,.)\]·]|$)|(?<![가-힣])외(?=[\s,.)\]·\d]|$)|기타|전국|그\s*밖|협의|추후|미정/;

/**
 * 제목의 지역이 근무지 목록(listed)의 어느 곳과도 다르면 ② 불일치 판정을 돌려준다 (11-21 통화). 아니면 undefined.
 * 제목 [대구], 근무지 '서울 또는 부산'이 그 예다. 틀린 ②를 내지 않도록 아래 경우에는 해당하지 않는 것으로 본다.
 * - 목록의 문장이 근무지를 말하지 않는다 ('배치 가능 지역: 서울, 부산'). '근무지' 칸이거나 문장이 스스로 근무지라고 말해야 한다.
 * - 목록이 '등', '외', '전국'처럼 다른 곳도 있을 수 있다고 적었다.
 * - 목록 문장에 제목의 지역이 글자로 적혀 있다 (AI가 그 곳을 빠뜨렸을 수 있다).
 * - 제목이 시·도만 적었고 목록에 그 시·도 안의 곳이 있다 ('다르다'가 아니다).
 */
function titleApartFromList(others: LocationMark[], listed: LocatedMark[]): Verdict | undefined {
  if (!listed.every((mark) => mark.where.endsWith("근무지") || statesWorkplace(mark.sourceLine))) return undefined;
  if (listed.some((mark) => OPEN_LIST.test(mark.sourceLine))) return undefined;
  const places = listed.flatMap((mark) => {
    const region = readableRegion(mark);
    return region ? [{ mark, region }] : [];
  });
  if (places.length < 2) return undefined;

  for (const title of others) {
    const region = isTitleMark(title) ? readableRegion(title) : undefined;
    if (!region) continue;
    if (!places.every((place) => compareRegions(region, place.region).relation === "different")) continue;
    if (places.some((place) => placeWrittenIn(place.mark.sourceLine, region, place.region) !== undefined)) continue;

    const label = describeRegion(region);
    const names: string[] = [];
    for (const place of places) {
      if (!names.includes(describeRegion(place.region))) names.push(describeRegion(place.region));
    }
    const asked = [...names.slice(0, -1), withDirection(names[names.length - 1])].join(", ");
    return {
      condition: "location",
      code: "CONFLICT",
      reason: `${withTopic(title.where)} '${label}'인데, 근무지에는 ${names.join(", ")}만 적혀 있습니다. 공고 안에서 근무지 표기가 서로 다릅니다.`,
      evidence: [title, ...listed].map(postingEvidence),
      questions: [`${withTopic(title.where)} ${label}, 근무지는 ${asked} 되어 있는데, 실제로 일하는 곳은 어디인가요?`],
      aiWritten: [],
      headline: "근무지가 다르게 적혀 있어요",
    };
  }
  return undefined;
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
  if (input.condition === "location") {
    const blocks = (["posting", "comparison"] as const).flatMap((source) =>
      workplaceBlocks(texts[source] ?? "").map((quotes) => ({ source, quotes })));
    const addresses = blocks.flatMap(({ source, quotes }) => quotes.map((text) => {
      const { sido, sigungu } = roadAddress(text)!;
      return { source, where: "근무지", text, sido, sigungu, vague: "" };
    }));
    if (addresses.length) {
      const others = candidates.filter((candidate) => {
        if (!candidate || typeof candidate !== "object" || !("text" in candidate) || typeof candidate.text !== "string"
          || !("source" in candidate) || !("where" in candidate) || candidate.where === "제목"
          || ("vague" in candidate && candidate.vague)) return true;
        const quote = candidate.text;
        const source = candidate.source;
        return !addresses.some((row) => row.source === source && row.text.includes(quote) &&
          (texts[row.source] ?? "").split(quote).length === 2);
      });
      const result = judge(input, [...addresses, ...others], texts);
      const verdict = withoutDuplicateEvidence(result.verdict);
      const allQuotes = addresses.map((row) => row.text);
      const listPerPosting = blocks.length === new Set(blocks.map((block) => block.source)).size;
      if (verdict.code === "NO_EVIDENCE" && !result.dropped.length && listPerPosting && blocks.some((block) => block.quotes.length > 1) &&
        verdict.evidence.every((e) => e.kind === "posting" && addresses.some((row) => e.sourceName === SOURCE_NAMES[row.source] && e.text === row.text)) &&
        addresses.every((row) => verdict.evidence.some((e) => e.sourceName === SOURCE_NAMES[row.source] && e.text === row.text)) &&
        !allQuotes.some((text) => /협의|본사/.test(text))) {
        const places = allQuotes.filter((item, i) => !allQuotes.slice(0, i).some((prior) => sameBuilding(prior, item)));
        if (places.length > 1) {
          const regions = places.map((item) => roadAddress(item)!.label);
          const labels = regions.map((region, i) => regions.indexOf(region) === regions.lastIndexOf(region)
            ? region : region + " " + roadAddress(places[i])!.road + " " + roadAddress(places[i])!.number);
          return { dropped: result.dropped, verdict: {
            ...verdict, code: "NO_EVIDENCE", headline: "공고에 근무지가 " + places.length + "곳 적혀 있어요",
            reason: labels.join(" · ") + ". 공고의 주소 목록만으로는 지원할 직무의 배치 장소를 확인할 수 없어요.",
            questions: [labels.join(", ") + " 중 제가 지원하는 직무는 어디에서 근무하나요?"],
          } };
        }
      }
      return { verdict, dropped: result.dropped };
    }
  }
  const { verdict, dropped } = judge(input, candidates, texts);
  if (input.condition === "location" && !texts.comparison && verdict.code === "NO_EVIDENCE") {
    const places = commutingPlaces(texts.posting).filter((place) => !verdict.reason.includes(place));
    if (places.length) {
      verdict.reason += ` 근무지역과 통근 자격에 함께 적힌 곳은 ${places.join(", ")}입니다.`;
      verdict.evidence.push(...places.map((text) => ({ kind: "posting" as const, text, sourceName: SOURCE_NAMES.posting, asOf: input.asOf })));
    }
  }
  return { verdict: withoutDuplicateEvidence(verdict), dropped };
}

/** 엔진이 고용형태로 받는 말 전부 (정규직, 계약직, 인턴, 비정규직, 무기계약, 시간제, 위촉 등). 목록을 따로 두지 않는다. */
const FORM_WORDS = [...new Set(Object.values(EMPLOYMENT_WORDS).flat())];

/** 글에 고용형태를 가리키는 말이 있는가. 원문 일치 검사처럼 띄어쓰기를 뺀 글에서 찾는다. */
function hasFormWord(text: string): boolean {
  const compact = text.replace(/\s/g, "");
  return FORM_WORDS.some((word) => compact.includes(word));
}

/**
 * 첫 호출이 이 시간 안에 끝났을 때만 한 번 더 묻는다. 화면은 45초까지만 기다린다. AI 호출 하나가 기다리는 시간은 지금 20초이고
 * PR #33이 40초로 늘린다. 40초일 때도 두 번을 합쳐 45초 안에 들어오게 3초로 둔다.
 * 형태를 하나도 옮기지 않은 답은 짧아서 보통 1~2초에 온다.
 */
const ASK_AGAIN_WITHIN_MS = 3_000;

/** AI가 옮긴 고용형태 후보 가운데 원문 일치 검사를 지나고 형태가 읽힌 것이 있는가 */
function hasStatedForm(candidates: readonly unknown[], texts: SourceTexts, asOf: string): boolean {
  return verifyEmployment(candidates, texts, asOf).marks.some((mark) => mark.value !== "표기없음");
}

/** 한 게시본에서 모집부문 줄 자체가 유일한 고용형태 근거일 때만 원문 후보를 복원한다. */
function explicitRoleForm(texts: SourceTexts) {
  if (texts.comparison || /전환/.test(texts.posting)) return;
  const lines = texts.posting.split(/\r?\n/).map((line) => line.trim());
  const relevant = lines.filter((line) => hasFormWord(line) || /^모집\s*(?:부문|분야|직무)/.test(line));
  if (relevant.length !== 1) return;
  const [text] = relevant;
  const match = /^모집\s*(?:부문|분야|직무)(?:\s*[:：]\s*|\s+)([가-힣A-Za-z0-9·/ -]+?)\s*[(（]\s*(정규직|계약직|무기계약직|비정규직|인턴)\s*[)）]$/.exec(text);
  if (!match || hasFormWord(match[1]) || /우대|제외|경험|예시|아님/.test(match[1])) return;
  return { source: "posting", where: "본문", text, value: match[2] };
}

/**
 * 고용형태: AI가 형태가 적힌 문장을 하나도 옮기지 않았는데 글에는 형태를 가리키는 말이 있으면 한 번만 더 묻는다.
 * 실제 호출에서 '사무보조 채용 / 고용형태: 계약직 / 복리후생: 정규직과 동일한 복지 제공'을 넣으면, AI가 세 번에 한 번꼴로
 * 제목만 '표기없음'으로 옮기고 끝냈다(11-22, 30번 가운데 11번). 그러면 '공고에서 고용형태 표기를 찾지 못했습니다'가 나온다.
 * - 두 번째 답에 형태가 있을 때만 그 답을 쓴다. 없으면 첫 답을 쓴다(전과 같은 판정).
 * - 두 번째 호출이 실패해도 첫 답을 쓴다. 판정 실패로 만들지 않는다.
 * - 첫 호출이 오래 걸렸으면 다시 묻지 않는다.
 * 모집부문 줄에서 유일한 형태가 확인되면 원문 후보를 검증기에 보내고 재호출은 생략한다.
 */
async function askedAgainIfNoForm(
  ask: AskModel,
  input: JudgePostingInput,
  texts: SourceTexts,
  first: unknown[],
  elapsedMs: number,
): Promise<unknown[]> {
  if (input.condition !== "employment") return first;
  if (!hasFormWord(`${texts.posting}\n${texts.comparison ?? ""}`)) return first;
  if (hasStatedForm(first, texts, input.asOf)) return first;
  const explicit = explicitRoleForm(texts);
  if (explicit) return [...first, explicit];
  if (elapsedMs > ASK_AGAIN_WITHIN_MS) return first;
  try {
    const second = await extractCandidates(ask, input.condition, texts);
    return hasStatedForm(second, texts, input.asOf) ? second : first;
  } catch {
    return first;
  }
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

  const noEvidence = (reason: string, headline: string): Verdict => ({
    condition: input.condition,
    code: "NO_EVIDENCE",
    reason,
    evidence: [],
    questions: [FALLBACK_QUESTIONS[input.condition]],
    aiWritten: [],
    headline,
  });

  if (posting.text.length + (texts.comparison?.length ?? 0) > MAX_TEXT_LENGTH) {
    return { verdict: noEvidence(TOO_LONG_REASON, "글이 너무 길어요"), masked, dropped: [], aiFailed: false, tooLong: true };
  }

  let candidates: unknown[];
  try {
    const started = Date.now();
    const first = await extractCandidates(deps.ask, input.condition, texts);
    candidates = await askedAgainIfNoForm(deps.ask, input, texts, first, Date.now() - started);
  } catch (error) {
    // 화면에는 쉬운 말만 내고, 까닭은 서버 기록용으로 따로 돌려준다.
    return {
      verdict: noEvidence(AI_FAILED_REASON, "공고를 읽지 못했어요"),
      masked,
      dropped: [],
      aiFailed: true,
      tooLong: false,
      aiError: error instanceof Error ? error.message : UNKNOWN_ERROR,
    };
  }

  return { ...judgeDeduped(input, candidates, texts), masked, aiFailed: false, tooLong: false };
}
