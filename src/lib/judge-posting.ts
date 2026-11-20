/**
 * 공고 한 건 판정 (기준 문서 5장 1~5단계를 잇는다).
 *
 * 1. 연락처 가리기 → 2. AI로 문장 뽑기 → 3. 원문 일치·허용 값 검사 → 5. 엔진 판정.
 * AI가 실패하거나 틀린 답을 내면 ④ 근거 부족으로 두고 그 사실을 알린다. 추측으로 채우지 않는다.
 * 서버에서만 부른다 (deps.ask가 실제 AI 호출이면 키가 필요하다).
 */
import type { CompanyFact, Evidence, Verdict } from "@/types";
import { judgeEntry } from "@/engine/entry";
import { judgeLocation } from "@/engine/location";
import type { LocationMark } from "@/engine/location";
import { postingEvidence } from "@/engine/marks";
import type { AskModel } from "./ai/client";
import { extractCandidates } from "./ai/extract";
import { maskContacts, type MaskCounts } from "./ai/mask";
import { verifyEntry, verifyLocation, type Dropped, type SourceTexts } from "./ai/verify";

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
  const { marks, dropped } = verifyLocation(candidates, texts, input.asOf);
  const engineVerdict = judgeLocation(marks, input.facts ?? []);
  // 지역을 읽어 내지 못한 근무지 문장이 있으면 엔진의 판정을 쓰지 않고 ④로 둔다.
  // - 문장에 없는 지역 값을 지운 경우
  // - AI가 시·도, 시·군·구, 본사·협의를 모두 비워 둔 경우
  // 엔진은 값이 하나도 없는 문장을 빼고 보므로, 남은 문장만으로 잘못된 ①이 나올 수 있다.
  // 다만 읽은 지역끼리 이미 어긋나면(②) 그대로 둔다. 엔진도 불일치를 '못 읽은 문장'보다 먼저 본다.
  const unreadPlace =
    dropped.some((item) => item.reason === "value-not-in-text") || marks.some(hasNoPlace);
  if (unreadPlace && engineVerdict.code !== "CONFLICT") {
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
