import type { Verdict } from "@/types";

/** 상한 또는 다른 경력 요건을 가리키는 말만으로는 최소 경력을 정할 수 없다. */
export function unspecifiedEntryRequirement(text: string): boolean {
  return /^(?:[·•-]\s*)?(?:(?:(?:관련|업무|실무|동종|업계|직무|분야|유관)\s*)*경력\s*[:：]?\s*)?(?:최대\s*)?\d+(?:\.\d+)?\s*(?:년|개월)\s*(?:이하|이내|미만|↓)[.!]?$/.test(text.trim()) ||
    /^(?:경력\s*[:：]\s*)?경력\s*요건\s*부합자$/.test(text.trim());
}
import { withDirection, withTopic } from "./korean";
import { postingEvidence, type PostingMark } from "./marks";

/** 경력 표기를 정리한 값 (기준 문서 4-2 A). */
export type EntryValue = "신입가능" | "경력만" | "무관" | "표기없음";

/** 공고에서 뽑은 경력 표기 하나. where 예: "제목", "지원자격", "두 번째 게시본 지원자격" */
export interface EntryMark extends PostingMark {
  value: EntryValue;
}

/** 이유와 질문 문장에 쓰는 말 */
const LABELS: Record<EntryValue, string> = {
  신입가능: "신입",
  무관: "경력 무관",
  경력만: "경력",
  표기없음: "표기 없음",
};

/**
 * 판정 규칙 A: 신입 지원 가능 (기준 문서 4-2 A).
 *
 * - 표기가 없는 칸은 빼고, 표기가 있는 칸끼리만 비교한다.
 * - '신입'과 '경력 무관'은 둘 다 신입이 지원할 수 있다는 뜻이라 서로 맞는 것으로 본다.
 * - 신입이 지원할 수 있다는 표기와 '경력'이 섞여 있으면 ② 불일치.
 * - 표기가 하나도 없으면 ④ 근거 부족.
 * - ①의 이유에는 공고 안의 표기끼리 비교했다는 것(한 곳뿐이면 그 한 곳만 봤다는 것)을 적는다.
 */
export function judgeEntry(marks: EntryMark[]): Verdict {
  const marked = marks.filter((mark) => mark.value !== "표기없음");

  if (marked.length === 0) {
    return {
      condition: "entry",
      code: "NO_EVIDENCE",
      reason: "공고에서 신입·경력 표기를 찾지 못했습니다.",
      // 표기는 없어도, 어느 문장을 살펴봤는지는 보여 준다.
      evidence: marks.map(postingEvidence),
      questions: ["신입도 지원할 수 있나요?"],
      aiWritten: [],
      headline: "신입 지원 여부를 확인해야 해요",
    };
  }

  const evidence = marked.map(postingEvidence);
  // 같은 칸의 같은 표기가 여러 줄이면 한 번만 적는다 (직급마다 경력을 적은 공고에서 "지원자격은 '경력'"이 줄 수만큼 되풀이됐다).
  // 근거 문장(evidence)은 줄이지 않는다.
  const summary = [...new Set(marked.map((mark) => `${withTopic(mark.where)} '${LABELS[mark.value]}'`))].join(", ");
  const firstOpen = marked.find((mark) => mark.value !== "경력만");
  const firstCareerOnly = marked.find((mark) => mark.value === "경력만");

  if (firstOpen && firstCareerOnly) {
    const [first, second] =
      marked.indexOf(firstOpen) < marked.indexOf(firstCareerOnly)
        ? [firstOpen, firstCareerOnly]
        : [firstCareerOnly, firstOpen];
    return {
      condition: "entry",
      code: "CONFLICT",
      reason: `${summary}입니다. 신입이 지원할 수 있는지가 서로 다르게 적혀 있습니다.`,
      evidence: [first, second, ...marked.filter((mark) => mark !== first && mark !== second)].map(postingEvidence),
      questions: [
        `${withTopic(first.where)} ${LABELS[first.value]}, ${withTopic(second.where)} ${withDirection(LABELS[second.value])} 되어 있는데, 신입도 지원할 수 있나요?`,
      ],
      aiWritten: [],
      headline: "신입 지원 여부가 다르게 적혀 있어요",
    };
  }

  // 이 조건의 ①은 공고 안의 표기끼리 맞는다는 뜻이다.
  // '공식 자료로 확인했다'로 읽히지 않게, 무엇끼리 비교했는지 이유에 적는다.
  const conclusion = firstCareerOnly
    ? "신입은 지원 대상이 아닙니다."
    : "신입이 지원할 수 있습니다.";
  const basis =
    marked.length === 1
      ? "공고에서 표기를 찾은 곳은 이 한 곳뿐이고, 공식 자료와 대조한 것은 아닙니다."
      : "공고 안의 표기끼리 비교한 결과이고, 공식 자료와 대조한 것은 아닙니다.";

  return {
    condition: "entry",
    code: "CONFIRMED",
    reason: `${summary}입니다. ${conclusion} ${basis}`,
    evidence,
    questions: [],
    aiWritten: [],
    headline: firstCareerOnly ? careerHeadline(marked) : "경력 요건상 신입 지원 가능",
  };
}

/**
 * 경력 표기에서 'N년 이상' 요건을 읽는 식. 연수가 '경력'에 바로 붙어 있을 때만 읽는다
 * ('경력 3년 이상', '경력: 3년 이상', '경력이 3년 이상', '3년 이상 경력자', '3년 이상의 경력').
 * '창립 30년 이상 중견기업 경력사원'처럼 다른 말에 붙은 연수는 경력 요건이 아니라 읽지 않는다.
 * '년차', '년제'처럼 다른 말이 끼어도 읽지 않는다.
 */
const YEARS_AT_LEAST =
  /경력(?:이|은)?\s*[:：]?\s*(?:최소|만|총)?\s*(\d+)\s*년\s*이상|(?<![\d.,])(\d+)\s*년\s*이상\s*(?:의\s*)?경력/g;

/** 꼭 갖춰야 하는 요건이 아니라 더 쳐 주는 조건임을 알리는 말 */
const PREFERRED = /우대|선호|가점|가산점|우선/;

/**
 * '경력만' ①의 첫 줄. '경력만' 표기의 원문에서 코드가 'N년 이상'을 읽는다.
 * - 쉼표·괄호·빗금 등으로 나눈 마디 가운데 '우대'·'선호'·'가점'·'우선'이 들어 있는 마디는 요건이 아니므로 읽지 않는다.
 * - 읽은 N이 꼭 하나일 때만 연수를 적는다. 없거나 서로 다르면 '경력 필수'.
 *   연수를 읽지 못해도 '경력 필수'는 판정과 같은 답이다. 틀린 연수를 적는 것보다 낫다.
 */
function careerHeadline(marks: EntryMark[]): string {
  const years = new Set<number>();
  for (const mark of marks) {
    if (mark.value !== "경력만") continue;
    // 괄호 밖의 '우대'도 괄호 안 요건을 수식할 수 있다.
    const required = mark.text
      .replace(/[（(]\s*(우대(?:사항|조건)?|선호|가산점|가점|우선)\s*[)）]/g, " $1")
      .replace(/[（(][^()（）]*[)）]\s*(?:우대|선호|가산?점|가점|우선)/g, "")
      .replace(/경력\s*[:：]?\s*[（(]\s*(\d+)\s*년\s*(?:이상|↑)\s*[)）]/g, "경력 $1년 이상")
      .replace(/(경력\s*[:：]?\s*\d+\s*년)\s*↑/g, "$1 이상");
    if (/또는|혹은|택\s*(?:일|1)|중\s*(?:하나|한 가지)/.test(required)) return "경력 필수";
    for (const clause of required.split(/[,，/()（）[\]·;\n]|(?<=필수)\s+(?:및|그리고)\s+/)) {
      if (PREFERRED.test(clause)) continue;
      for (const match of clause.matchAll(YEARS_AT_LEAST)) years.add(Number(match[1] ?? match[2]));
    }
  }
  return years.size === 1 ? `경력 ${[...years][0]}년 이상 필수` : "경력 필수";
}
