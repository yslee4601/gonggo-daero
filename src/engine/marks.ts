import type { Evidence } from "@/types";

/**
 * 공고에서 뽑은 문장 하나. 판정 규칙이 받는 재료다.
 * 문장을 뽑고(원문 그대로) 값을 정리하는 일은 src/lib/ai와 그 검사 코드가 하고,
 * 여기(src/engine)는 정리된 값을 받아 규칙만 적용한다. AI를 부르지 않는다.
 */
export interface PostingMark {
  /** 어디서 뽑았나. 이유와 질문 문장에 그대로 쓴다. 예: "제목", "지원자격", "근무지" */
  where: string;
  /** 공고 원문 문장 그대로 */
  text: string;
  /** 예: "공고 본문(잡코리아 게시본)" */
  sourceName: string;
  sourceUrl?: string;
  /** 기준일 (YYYY-MM-DD). 공고를 받은 날 */
  asOf: string;
}

/** 공고 문장을 화면에 낼 근거로 바꾼다. */
export function postingEvidence(mark: PostingMark): Evidence {
  const evidence: Evidence = {
    kind: "posting",
    text: mark.text,
    sourceName: mark.sourceName,
    asOf: mark.asOf,
  };
  if (mark.sourceUrl !== undefined) evidence.sourceUrl = mark.sourceUrl;
  return evidence;
}
