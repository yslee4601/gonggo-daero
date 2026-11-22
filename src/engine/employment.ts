import type { Verdict } from "@/types";
import { withAnd, withDirection, withSubject, withTopic } from "./korean";
import { postingEvidence, type PostingMark } from "./marks";

/**
 * 고용형태 표기를 정리한 값 (기준 문서 4-2 C).
 * "비정규직"은 형태를 '비정규직'이라고만 적은 경우다 (공공기관 채용정보의 고용형태 칸에 자주 나온다).
 * "무기계약직"은 '무기계약직'이라고 적은 경우다. 공공기관 채용정보는 정규직, 무기계약직, 비정규직을 서로 다른 형태로 나눠 적는다.
 * "기타"는 공무직, 파견, 프리랜서, 아르바이트처럼 그 밖에 적힌 형태다.
 */
export type EmploymentValue = "정규직" | "계약직" | "인턴" | "비정규직" | "무기계약직" | "기타" | "표기없음";

/** 공고에서 뽑은 고용형태 문장 하나. where 예: "제목", "고용형태", "본문", "두 번째 게시본 고용형태" */
export interface EmploymentMark extends PostingMark {
  value: EmploymentValue;
  /** 원문 줄이 입사 형태 하나를 명시할 때만 남긴 기타 표기 */
  otherForm?: string;
  /**
   * 이 문장이 정규직 전환을 말할 때만.
   * - "기준있음" / "기준없음": 전환할 수 있다고 적었고, 전환 기준(조건·시기·심사 방법)이 문장에 적혀 있는지
   * - "없음": 전환이 없다고 적었다 (예: '정규직 전환 해당없음')
   */
  conversion?: "기준있음" | "기준없음" | "없음";
}

export const EMPLOYMENT_WORDS: Partial<Record<EmploymentValue, readonly string[]>> = {
  정규직: ["정규직", "정직원"],
  계약직: ["계약직", "기간제"],
  인턴: ["인턴"],
  // 실제 공공기관 공고의 고용형태 칸에 '비정규직'이라고만 적힌 것이 많다 (30건 가운데 16건).
  비정규직: ["비정규직"],
  // '무기계약직', '무기 계약직', '무기계약 근로자'. 화면에는 '무기계약직'이라고 보여 주므로 이 말이 문장에 있어야 한다.
  무기계약직: ["무기계약"],
  // '기타'도 아무 문장에나 붙일 수 없다. 그 밖의 형태를 가리키는 말이 문장에 있어야 한다.
  // (실제 호출에서 AI가 고용형태 말이 없는 제목을 '기타'라고 답한 일이 있었다.)
  기타: [
    "무기계약",
    "공무직",
    "파견",
    "도급",
    "용역",
    "프리랜서",
    "위촉",
    "촉탁",
    "아르바이트",
    "알바",
    "파트타임",
    "시간제",
    "단시간",
    "일용",
  ],
};

/** 원문에 적힌 현재 고용형태의 위치. 다른 형태의 일부나 전환 대상은 같은 길이로 가린다. */
export function formPosition(value: EmploymentValue, text: string): number {
  const skip = value === "정규직" ? /비정규직|(?:정규직|정직원)(?:으로)?전환/g
    : value === "계약직" ? /무기계약직/g
    : value === "무기계약직" || value === "기타" ? /무기계약직?(?:으로)?전환/g : undefined;
  const compact = text.replace(/\s/g, "");
  const source = skip ? compact.replace(skip, (match) => "_".repeat(match.length)) : compact;
  const starts = (EMPLOYMENT_WORDS[value] ?? []).map((word) => source.indexOf(word)).filter((at) => at >= 0);
  return Math.min(...starts);
}

/** 이유와 질문 문장에 쓰는 말 */
const LABELS: Record<EmploymentValue, string> = {
  정규직: "정규직",
  계약직: "계약직",
  인턴: "인턴",
  비정규직: "비정규직",
  // 지원자가 무엇을 확인할지 알 수 있게, 공고에 적힌 말 그대로 보여 준다 ('그 밖의 형태'로 뭉뚱그리지 않는다).
  무기계약직: "무기계약직",
  기타: "그 밖의 형태",
  표기없음: "표기 없음",
};

const NO_MARK_QUESTION = "고용형태는 정규직인가요, 계약직이나 인턴인가요?";

const CONVERSION_QUESTIONS = [
  "정규직 전환은 어떤 기준으로 정해지나요?",
  "전환 여부는 언제, 어떤 절차로 정해지나요?",
];

const CONVERSION_CONFLICT_QUESTION =
  "공고에 정규직 전환이 없다는 문장과 전환할 수 있다는 문장이 함께 있는데, 어느 쪽이 맞나요?";

/**
 * 한 공고 안에 함께 적혀 있어도 서로 어긋나지 않는 표기.
 * 서로 다른 문장의 '인턴', '계약직', '비정규직'은 같은 자리를 설명하는 표기로 보고 불일치로 알리지 않는다
 * (실제 공공기관 공고 요약에 '고용형태: 청년인턴(체험형)'과 '근무분야: 계약직'이, 또 제목의 '기간제'와
 * '고용형태: 비정규직'이 함께 나온다).
 * '인턴은 계약직의 한 가지'라고 일반화하지 않는다. 인턴만 적힌 공고에 계약 기간이나 전환을 덧붙이지 않는다.
 */
const NON_REGULAR: readonly EmploymentValue[] = ["인턴", "계약직", "비정규직"];

/**
 * 서로 다른 문장에 적힌 두 표기의 관계.
 * - "agree": 한 자리를 설명하는 표기로 본다 (①).
 * - "clash": 서로 어긋난다 (②).
 * - "stage": 같은 시점의 형태인지 알 수 없다 (④).
 */
type Relation = "agree" | "clash" | "stage";

/**
 * 두 표기의 관계를 정한다.
 * - '무기계약직'과 '비정규직'은 서로 다른 형태다. 서로 다른 문장에 적혀 있으면 어긋난다고 알린다 (11-21 두 사람이 정함).
 * - '무기계약직'과 '정규직'은 어긋난다고 보지 않고, 더 구체적인 '무기계약직'으로 보여 준다 (11-22 두 사람이 정함).
 *   이 ①이 확인하는 것은 공고에 고용형태가 '무기계약직'이라고 적혀 있다는 것까지다.
 * - '무기계약직'과 '계약직'·'인턴'은 어긋난다고도 맞는다고도 하지 않는다 (11-22 두 사람이 정함). 계약직이나 인턴으로
 *   일한 뒤에 무기계약직이 되는 자리일 수 있어, 같은 시점의 형태인지 공고만으로 알 수 없다. 입사할 때의 형태를 묻는다.
 *   ('계약기간 1년'처럼 형태 말이 없는 문장을 읽어 ②를 내는 것은 이번 제출에 넣지 않는다.)
 * - '그 밖의 형태'는 '비정규직'과도 '무기계약직'과도 어긋난다고 보지 않는다. '그 밖의 형태'에는 파견·단시간처럼
 *   비정규직에 드는 형태와, 무기계약직을 달리 부르는 말(공무직)이 섞여 있어, 어긋난다고 단정하면 틀린 경보가 된다.
 */
const OTHER_ALIASES: Record<string, string> = {
  파견직: "파견", 도급직: "도급", 용역직: "용역", 촉탁직: "촉탁", 위촉직: "위촉", 일용직: "일용",
  알바: "아르바이트", 단시간: "시간제", 파트타임: "시간제",
};

function relationOf(first: EmploymentMark, second: EmploymentMark): Relation {
  const a = first.value;
  const b = second.value;
  // 두 게시본이 저마다 '그 밖의 형태' 하나를 분명히 적었으면 그 말끼리 견준다 ('파견'과 '프리랜서'는 어긋난다. 11-22 예소가 정함).
  if (a === "기타" && b === "기타" && first.sourceName !== second.sourceName && first.otherForm && second.otherForm) {
    const same =
      (OTHER_ALIASES[first.otherForm] ?? first.otherForm) === (OTHER_ALIASES[second.otherForm] ?? second.otherForm);
    return same ? "agree" : "clash";
  }
  if (a === b) return "agree";
  if (NON_REGULAR.includes(a) && NON_REGULAR.includes(b)) return "agree";
  const has = (value: EmploymentValue) => a === value || b === value;
  if (has("무기계약직")) {
    if (has("정규직") || has("기타")) return "agree";
    if (has("계약직") || has("인턴")) return "stage";
    return "clash";
  }
  return has("기타") && has("비정규직") ? "agree" : "clash";
}

/** 형태 표기들 가운데 그 관계인 첫 두 표기 */
function firstPair(stated: EmploymentMark[], relation: Relation): [EmploymentMark, EmploymentMark] | undefined {
  for (let i = 0; i < stated.length; i += 1) {
    for (let j = i + 1; j < stated.length; j += 1) {
      if (relationOf(stated[i], stated[j]) === relation) return [stated[i], stated[j]];
    }
  }
  return undefined;
}

/** '무기계약직'과 '계약직'·'인턴'이 따로 적혔을 때의 첫 줄 (judge-posting.ts가 이 판정을 알아보는 데도 쓴다) */
export const STAGE_HEADLINE = "입사할 때의 고용형태를 확인해야 해요";
const STAGE_QUESTION = "입사할 때 적용되는 고용형태는 무엇인가요?";

/** 이유에 형태를 적는 순서 (공고에 적힌 순서와 상관없이 늘 같은 순서로 적는다) */
const SHOWN_ORDER: readonly EmploymentValue[] = ["정규직", "무기계약직", "인턴", "계약직", "비정규직", "기타"];

/**
 * 같은 출처의 같은 문장에 서로 다른 형태가 둘 이상 적혀 있으면, 그 문장의 형태 이름을 적힌 순서대로
 * (겹치지 않게) 돌려준다. 그런 문장이 없으면 undefined.
 * AI는 '정규직, 계약직'처럼 여러 형태를 적은 문장 하나를 형태마다 나눠 답한다 (실제 호출에서 확인).
 */
function formsListedInOneSentence(marks: EmploymentMark[]): string[] | undefined {
  const sentences = new Map<string, { text: string; values: EmploymentValue[] }>();
  for (const mark of marks) {
    const key = JSON.stringify([mark.sourceName, mark.text]);
    const sentence = sentences.get(key) ?? { text: mark.text, values: [] };
    if (!sentence.values.includes(mark.value)) sentence.values.push(mark.value);
    sentences.set(key, sentence);
  }
  for (const { text, values } of sentences.values()) {
    if (values.length < 2) continue;
    return values.sort((a, b) => formPosition(a, text) - formPosition(b, text)).map((value) => LABELS[value]);
  }
  return undefined;
}

function conversionDetails(marks: EmploymentMark[]) {
  const conversions = marks.filter((mark) => mark.conversion !== undefined);
  const saysNone = conversions.some((mark) => mark.conversion === "없음");
  const saysPossible = conversions.some((mark) => mark.conversion !== "없음");
  let conversionNote = "";
  let conversionHeadline = "";
  let questions: string[] = [];
  if (saysNone && saysPossible) {
    conversionNote = " 정규직 전환에 대해서는 문장마다 다르게 적혀 있습니다(근거 부족).";
    conversionHeadline = "정규직 전환 여부가 다르게 적혀 있어요";
    questions = [CONVERSION_CONFLICT_QUESTION];
  } else if (saysNone) {
    // 공고에 이미 답이 있다. 전환 기준을 묻지 않는다.
    conversionNote = " 공고에 정규직 전환은 없다고 적혀 있습니다.";
    conversionHeadline = "정규직 전환 없음";
  } else if (conversions.some((mark) => mark.conversion === "기준있음")) {
    conversionNote = " 정규직 전환 기준은 공고에 적혀 있습니다.";
    conversionHeadline = "정규직 전환 기준이 적혀 있어요";
  } else if (conversions.length > 0) {
    conversionNote =
      " 정규직 전환을 말하는 문장이 있지만, 전환 기준은 공고에 적혀 있지 않습니다(근거 부족).";
    conversionHeadline = "정규직 전환 기준은 공고에 없어요";
    questions = [...CONVERSION_QUESTIONS];
  }
  return { conversionNote, conversionHeadline, questions };
}

/**
 * 판정 규칙 C: 고용형태·전환 (기준 문서 4-2 C).
 *
 * - 표기가 없는 문장은 빼고, 형태가 적힌 문장끼리만 비교한다. 하나도 없으면 ④.
 * - 한 문장에 형태가 여러 가지 적혀 있으면(목록) 어느 자리인지 알 수 없어 ④.
 * - 서로 다른 문장(제목·본문·두 번째 게시본)의 형태가 다르면 ②. 단, 한 공고의 '인턴'과 '계약직'은
 *   같은 자리를 설명하는 표기로 보고 두 표기를 함께 보여 준다. '무기계약직'과 '비정규직'은 ②다.
 * - 모두 같으면 ①. '전환 가능'처럼 전환 기준이 없는 전환 문장은 형태는 ①로 두고,
 *   이유에 전환 기준은 근거 부족이라고 따로 적고 질문을 만든다.
 * - 전환이 없다고 적힌 공고에는 전환 기준을 묻지 않는다. 전환이 없다는 문장과 있다는 문장이 함께 있으면 어느 쪽인지 묻는다.
 */
export function judgeEmployment(marks: EmploymentMark[]): Verdict {
  const stated = marks.filter((mark) => mark.value !== "표기없음");

  const { conversionNote, conversionHeadline, questions } = conversionDetails(marks);

  if (stated.length === 0) {
    return {
      condition: "employment",
      code: "NO_EVIDENCE",
      reason: "공고에서 고용형태 표기를 찾지 못했습니다." + conversionNote,
      // 형태는 없어도, 살펴본 문장(전환만 말하는 문장 등)은 보여 준다.
      evidence: marks.map(postingEvidence),
      questions: [NO_MARK_QUESTION, ...questions],
      aiWritten: [],
      headline: "고용형태를 확인해야 해요",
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
      headline: `${listed.join("·")} · 지원할 모집단위의 고용형태를 확인해야 해요`,
    };
  }

  // 서로 맞지 않는 첫 두 표기를 찾는다. ('비정규직'은 '계약직'과도 '그 밖의 형태'와도 맞지만
  // '계약직'과 '그 밖의 형태'는 맞지 않고, '그 밖의 형태'는 '비정규직'과도 '무기계약직'과도 맞지만
  // '비정규직'과 '무기계약직'은 맞지 않으므로, 맨 앞 표기하고만 견주지 않고 둘씩 모두 견준다.)
  const clash = firstPair(stated, "clash");
  const first = clash ? clash[0] : stated[0];
  const second = clash?.[1];
  const concrete = first.value === "기타" && second?.value === "기타";
  const labelOf = (mark: EmploymentMark) => (concrete && mark.otherForm) || LABELS[mark.value];
  // 같은 칸의 같은 표기가 여러 줄이면 한 번만 적는다. 근거 문장(evidence)은 줄이지 않는다.
  const summary = [...new Set(stated.map((mark) => `${withTopic(mark.where)} '${labelOf(mark)}'`))].join(", ");


  if (second) {
    return {
      condition: "employment",
      code: "CONFLICT",
      reason: `${summary}입니다. 공고 안에서 고용형태가 서로 다르게 적혀 있습니다.`,
      evidence,
      questions: [
        `${withTopic(first.where)} ${labelOf(first)}, ${withTopic(second.where)} ${withDirection(labelOf(second))} 되어 있는데, 실제 고용형태는 무엇인가요?`,
      ],
      aiWritten: [],
      headline: "고용형태가 다르게 적혀 있어요",
    };
  }

  // 어긋나는 표기는 없지만 '무기계약직'과 '계약직'·'인턴'이 따로 적혀 있으면, 같은 시점의 형태인지 알 수 없어 ④.
  const stage = firstPair(stated, "stage");
  if (stage) {
    const earlier = stage[0].value === "무기계약직" ? stage[1].value : stage[0].value;
    return {
      condition: "employment",
      code: "NO_EVIDENCE",
      reason: `${summary}입니다. 처음부터 무기계약직인지, ${withDirection(LABELS[earlier])} 일한 뒤에 무기계약직이 되는지 공고만으로 알 수 없습니다.`,
      evidence,
      questions: [STAGE_QUESTION],
      aiWritten: [],
      headline: STAGE_HEADLINE,
    };
  }

  // 이 조건의 ①은 공고 안의 표기끼리 맞는다는 뜻이다.
  // '공식 자료로 확인했다'로 읽히지 않게, 무엇끼리 비교했는지 이유에 적는다.
  const basis =
    stated.length === 1
      ? "공고에서 표기를 찾은 곳은 이 한 곳뿐이고, 공식 자료와 대조한 것은 아닙니다."
      : "공고 안의 표기끼리 비교한 결과이고, 공식 자료와 대조한 것은 아닙니다.";

  // 서로 맞는 표기가 여러 가지 함께 적혀 있으면(인턴·계약직·비정규직 등) 모두 보여 주고, 왜 불일치로 보지 않았는지 적는다.
  const shown = SHOWN_ORDER.filter((value) => stated.some((mark) => mark.value === value)).map((value) => LABELS[value]);
  const last = shown[shown.length - 1];
  const together =
    shown.length === 2
      ? `'${shown[0]}'${withAnd(shown[0]).slice(shown[0].length)} '${last}'${withSubject(last).slice(last.length)}`
      : `${shown.slice(0, -1).map((label) => `'${label}'`).join(", ")}, '${last}'${withSubject(last).slice(last.length)}`;
  // '정규직'과 '무기계약직'이 함께 적혀 있으면 더 구체적인 '무기계약직'으로 적는다.
  const indefinite =
    stated.some((mark) => mark.value === "정규직") && stated.some((mark) => mark.value === "무기계약직");
  const formSentence = indefinite
    ? "두 표기를 서로 어긋난다고 보지 않았고, 고용형태는 더 구체적으로 적힌 무기계약직입니다. 이 판정이 확인한 것은 공고에 고용형태가 무기계약직이라고 적혀 있다는 것까지입니다."
    : shown.length > 1
      ? `이 공고에는 ${together} 함께 적혀 있습니다. 한 공고 안에서 같은 자리를 설명하는 표기로 보고, 서로 어긋난다고 보지 않았습니다.`
      : `고용형태는 ${LABELS[first.value]}입니다.`;

  // 첫 줄: 형태(서로 맞는 표기가 여러 가지 함께 적혔으면 모두)와 전환
  const formHeadline = indefinite ? LABELS.무기계약직 : shown.length > 1 ? shown.join("·") : LABELS[first.value];
  const headline = conversionHeadline ? `${formHeadline} · ${conversionHeadline}` : formHeadline;

  // 근거: 형태가 적힌 문장과, 형태는 없지만 전환을 말하는 문장. 공고 순서대로.
  const evidenceMarks = marks.filter((mark) => mark.value !== "표기없음" || mark.conversion !== undefined);

  return {
    condition: "employment",
    code: "CONFIRMED",
    reason: `${summary}입니다. ${formSentence} ${basis}${conversionNote}`,
    evidence: evidenceMarks.map(postingEvidence),
    questions,
    aiWritten: [],
    headline,
  };
}
