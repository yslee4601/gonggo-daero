/**
 * 자료 약속. 두 사람과 두 AI가 같은 틀을 쓴다.
 * 기준은 docs/PROJECT_BRIEF.md 7장이다. 두 사람이 합의한 뒤에만 바꾼다.
 */

/** 조건: 신입 지원 가능 / 실제 근무지 / 고용형태·전환 / 보수 */
export type Condition = "entry" | "location" | "employment" | "pay";

/** 판정: ① 근거로 확인 / ② 출처 간 불일치 / ③ 기준이 달라 비교 곤란 / ④ 공개 근거 부족 */
export type VerdictCode =
  | "CONFIRMED"
  | "CONFLICT"
  | "NOT_COMPARABLE"
  | "NO_EVIDENCE";

export interface Evidence {
  kind: "posting" | "official" | "calc"; // 공고 원문 / 공식 자료 / 계산
  text: string; // 공고 문장 원문, 또는 공식 자료의 값
  sourceName: string; // 예: "공고 본문(잡코리아 게시본)", "사업보고서"
  sourceUrl?: string;
  asOf: string; // 기준일 (YYYY-MM-DD)
}

export interface Verdict {
  condition: Condition;
  code: VerdictCode;
  reason: string; // 판정 이유 (쉬운 말)
  evidence: Evidence[];
  questions: string[]; // 부스 질문 (①이면 비어 있을 수 있음)
  aiWritten: string[]; // AI가 쓴 항목 이름 (화면 표시용)
  /** 첫 줄: 사용자가 고른 조건에 대한 답을 한 줄로. 코드가 만든다 (AI가 쓰지 않는다). 없으면 화면은 이유부터 보여 준다. */
  headline?: string;
}

// ---------------------------------------------------------------------------
// 회사 사실. 회사마다 파일 하나로 둔다 (data/companies/회사id.json).
// ---------------------------------------------------------------------------

export type CompanyType = "상장" | "비상장" | "공공기관" | "외국";

/** official: 공시·등기·기관 공식 페이지 / secondary: 채용 사이트 등 2차 출처 */
export type FactLevel = "official" | "secondary";

export interface CompanyFact {
  /**
   * 자주 쓰는 key: hq_address, site_address(여러 개 가능), founded_on,
   * listed_market, new_hire_pay(공공기관 신입 초임), avg_pay(회사 전체 평균),
   * employees(기준일 필수)
   */
  key: string;
  value: string;
  /** secondary 값은 ① 판정의 근거로 쓰지 않고, 화면에는 "참고(2차 출처)"라고 적는다. */
  level: FactLevel;
  sourceName: string;
  sourceUrl?: string;
  asOf: string; // 기준일 (YYYY-MM-DD)
  checkedBy: string; // 원문을 확인한 사람. 비어 있는 값은 화면에 내지 않는다
  checkedOn: string; // 확인한 날 (YYYY-MM-DD)
}

/** 이름이 닮은 다른 회사와, 구분하는 법 */
export interface Lookalike {
  name: string;
  howToTell: string;
}

export interface Company {
  id: string;
  name: string;
  aliases: string[];
  lookalikes: Lookalike[];
  type: CompanyType;
  fair: { booth: boolean; interview: boolean; online: boolean };
  facts: CompanyFact[];
}
