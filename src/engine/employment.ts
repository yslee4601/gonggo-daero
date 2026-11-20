import type { Verdict } from "@/types";
import { withDirection, withTopic } from "./korean";
import { postingEvidence, type PostingMark } from "./marks";

/**
 * 고용형태 표기를 정리한 값 (기준 문서 4-2 C).
 * "기타"는 무기계약직, 파견, 프리랜서, 아르바이트처럼 그 밖에 적힌 형태다.
 */
export type EmploymentValue = "정규직" | "계약직" | "인턴" | "기타" | "표기없음";

/** 공고에서 뽑은 고용형태 문장 하나. where 예: "제목", "고용형태", "본문", "두 번째 게시본 고용형태" */
export interface EmploymentMark extends PostingMark {
  value: EmploymentValue;
  /** 이 문장이 정규직 전환을 말할 때만: 전환 기준(조건·시기·심사 방법)이 문장에 적혀 있는지 */
  conversion?: "기준있음" | "기준없음";
}

/** 이유와 질문 문장에 쓰는 말 */
const LABELS: Record<EmploymentValue, string> = {
  정규직: "정규직",
  계약직: "계약직",
  인턴: "인턴",
  기타: "그 밖의 형태",
  표기없음: "표기 없음",
};

const NO_MARK_QUESTION = "고용형태는 정규직인가요, 계약직이나 인턴인가요?";

const CONVERSION_QUESTIONS = [
  "정규직 전환은 어떤 기준으로 정해지나요?",
  "전환 여부는 언제, 어떤 절차로 정해지나요?",
];

/**
 * 같은 출처의 같은 문장에 서로 다른 형태가 둘 이상 적혀 있으면, 그 문장의 형태 이름을 적힌 순서대로
 * (겹치지 않게) 돌려준다. 그런 문장이 없으면 undefined.
 * AI는 '정규직, 계약직'처럼 여러 형태를 적은 문장 하나를 형태마다 나눠 답한다 (실제 호출에서 확인).
 */
function formsListedInOneSentence(marks: EmploymentMark[]): string[] | undefined {
  const sentences = new Map<string, EmploymentValue[]>();
  for (const mark of marks) {
    const key = JSON.stringify([mark.sourceName, mark.text]);
    const values = sentences.get(key) ?? [];
    if (!values.includes(mark.value)) values.push(mark.value);
    sentences.set(key, values);
  }
  for (const values of sentences.values()) {
    if (values.length > 1) return values.map((value) => LABELS[value]);
  }
  return undefined;
}

/**
 * 판정 규칙 C: 고용형태·전환 (기준 문서 4-2 C).
 *
 * - 표기가 없는 문장은 빼고, 형태가 적힌 문장끼리만 비교한다. 하나도 없으면 ④.
 * - 한 문장에 형태가 여러 가지 적혀 있으면(목록) 어느 자리인지 알 수 없어 ④.
 * - 서로 다른 문장(제목·본문·두 번째 게시본)의 형태가 다르면 ②.
 * - 모두 같으면 ①. '전환 가능'처럼 전환 기준이 없는 전환 문장은 형태는 ①로 두고,
 *   이유에 전환 기준은 근거 부족이라고 따로 적고 질문을 만든다.
 */
export function judgeEmployment(marks: EmploymentMark[]): Verdict {
  const stated = marks.filter((mark) => mark.value !== "표기없음");

  if (stated.length === 0) {
    return {
      condition: "employment",
      code: "NO_EVIDENCE",
      reason: "공고에서 고용형태 표기를 찾지 못했습니다.",
      // 형태는 없어도, 살펴본 문장(전환만 말하는 문장 등)은 보여 준다.
      evidence: marks.map(postingEvidence),
      questions: [NO_MARK_QUESTION],
      aiWritten: [],
    };
  }

  const evidence = stated.map(postingEvidence);

  const listed = formsListedInOneSentence(stated);
  if (listed) {
    const forms = [...listed.slice(0, -1), withDirection(listed[listed.length - 1])].join(", ");
    return {
      condition: "employment",
      code: "NO_EVIDENCE",
      reason: `공고의 한 문장에 고용형태가 여러 가지 적혀 있습니다(${listed.join(", ")}). 지원하는 자리가 어느 형태인지는 공고만으로 알 수 없습니다.`,
      evidence,
      questions: [`고용형태가 ${forms} 적혀 있는데, 제가 지원하는 자리는 어느 쪽인가요?`],
      aiWritten: [],
    };
  }

  const summary = stated
    .map((mark) => `${withTopic(mark.where)} '${LABELS[mark.value]}'`)
    .join(", ");
  const first = stated[0];
  const second = stated.find((mark) => mark.value !== first.value);

  if (second) {
    return {
      condition: "employment",
      code: "CONFLICT",
      reason: `${summary}입니다. 공고 안에서 고용형태가 서로 다르게 적혀 있습니다.`,
      evidence,
      questions: [
        `${withTopic(first.where)} ${LABELS[first.value]}, ${withTopic(second.where)} ${withDirection(LABELS[second.value])} 되어 있는데, 실제 고용형태는 무엇인가요?`,
      ],
      aiWritten: [],
    };
  }

  // 이 조건의 ①은 공고 안의 표기끼리 맞는다는 뜻이다.
  // '공식 자료로 확인했다'로 읽히지 않게, 무엇끼리 비교했는지 이유에 적는다.
  const basis =
    stated.length === 1
      ? "공고에서 표기를 찾은 곳은 이 한 곳뿐이고, 공식 자료와 대조한 것은 아닙니다."
      : "공고 안의 표기끼리 비교한 결과이고, 공식 자료와 대조한 것은 아닙니다.";

  const conversions = marks.filter((mark) => mark.conversion !== undefined);
  let conversionNote = "";
  let questions: string[] = [];
  if (conversions.some((mark) => mark.conversion === "기준있음")) {
    conversionNote = " 정규직 전환 기준은 공고에 적혀 있습니다.";
  } else if (conversions.length > 0) {
    conversionNote =
      " 정규직 전환을 말하는 문장이 있지만, 전환 기준은 공고에 적혀 있지 않습니다(근거 부족).";
    questions = [...CONVERSION_QUESTIONS];
  }

  // 근거: 형태가 적힌 문장과, 형태는 없지만 전환을 말하는 문장. 공고 순서대로.
  const shown = marks.filter((mark) => mark.value !== "표기없음" || mark.conversion !== undefined);

  return {
    condition: "employment",
    code: "CONFIRMED",
    reason: `${summary}입니다. 고용형태는 ${LABELS[first.value]}입니다. ${basis}${conversionNote}`,
    evidence: shown.map(postingEvidence),
    questions,
    aiWritten: [],
  };
}
