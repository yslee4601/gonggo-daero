import type { Condition, Verdict, VerdictCode } from "@/types";

export const views = [
  {
    id: "quick",
    label: "빠른 입력",
    title: "채용공고 확인",
    description: "공고 글을 붙여넣거나 이미지를 첨부하고, 확인할 조건을 하나 골라 주세요",
  },
  {
    id: "compare",
    label: "나란히 비교",
    title: "같은 공고 비교",
    description: "같은 채용공고가 여러 사이트에 올라왔다면 게시본을 나란히 넣어 보세요",
  },
  {
    id: "guided",
    label: "단계별 안내",
    title: "채용공고 확인",
    description: "공고를 먼저 넣고 확인할 조건을 고르는 순서로 진행해요",
  },
] as const;

export const conditions = [
  { id: "entry", title: "신입 지원 여부", description: "경력 요건과 신입 지원 여부" },
  { id: "location", title: "실제 근무지", description: "출근할 사업장 주소" },
  { id: "employment", title: "고용형태·전환", description: "계약 기간과 정규직 전환 조건" },
  { id: "pay", title: "보수", description: "급여와 근무시간" },
] as const;

export type View = (typeof views)[number]["id"];

type Example = {
  id: string;
  title: string;
  posting: string;
  comparison?: string;
  condition: Condition;
};

export const examples: readonly Example[] = [
  {
    id: "entry",
    title: "신입 표기가 다른 공고",
    posting: "IT 운영 신입 채용\n지원자격: 경력 무관\n고용형태: 정규직\n근무지: 서울 마포구\n급여: 회사 내규에 따름",
    comparison: "IT 운영 채용\n지원자격: 관련 경력 2년 이상\n고용형태: 정규직\n근무지: 서울 마포구\n급여: 회사 내규에 따름",
    condition: "entry",
  },
  {
    id: "location",
    title: "근무지와 본사 주소",
    posting: "물류 운영 담당자 채용\n근무지: 인천 서해구 물류센터\n본사: 서울 영등포구\n고용형태: 정규직",
    condition: "location",
  },
  {
    id: "pay",
    title: "급여가 회사 내규인 공고",
    posting: "고객지원 담당자 채용\n지원자격: 경력 무관\n급여: 회사 내규에 따름\n근무시간: 주 5일, 09:00~18:00",
    condition: "pay",
  },
];

export const verdictLabels: Record<VerdictCode, string> = {
  CONFIRMED: "① 근거로 확인",
  CONFLICT: "② 출처 간 불일치",
  NOT_COMPARABLE: "③ 기준이 달라 비교 곤란",
  NO_EVIDENCE: "④ 공개 근거 부족",
};

export const demoScenarios: readonly (Verdict & { exampleId: string })[] = [
  {
    code: "CONFLICT",
    aiWritten: [],
    exampleId: "entry",
    condition: "entry",
    reason: "같은 직무인데 기준 공고는 경력 무관으로, 비교 공고는 경력 2년 이상으로 안내해요",
    evidence: [
      { kind: "posting", sourceName: "기준 공고 · 지원자격", text: "지원자격: 경력 무관", asOf: "2026-11-20" },
      { kind: "posting", sourceName: "비교 공고 · 지원자격", text: "지원자격: 관련 경력 2년 이상", asOf: "2026-11-20" },
    ],
    questions: [
      "지원자격이 게시본마다 다르게 적혀 있는데, 경력이 없는 신입도 지원할 수 있나요?",
      "신입 지원자에게 인정되는 프로젝트나 인턴 경험이 있나요?",
      "최신 지원자격을 확인할 수 있는 공고 링크를 알려주실 수 있나요?",
    ],
  },
  {
    code: "NO_EVIDENCE",
    condition: "location",
    exampleId: "entry",
    aiWritten: [],
    reason: "두 공고 모두 서울 마포구를 안내하지만, 실제 배치를 대조할 사업장 자료는 이 예시에 없어요.",
    evidence: [
      { kind: "posting", sourceName: "기준 공고 · 근무지", text: "근무지: 서울 마포구", asOf: "2026-11-20" },
      { kind: "posting", sourceName: "비교 공고 · 근무지", text: "근무지: 서울 마포구", asOf: "2026-11-20" },
    ],
    questions: ["입사 후 실제로 출근할 사업장의 주소를 알려 주실 수 있나요?"],
  },
  {
    code: "CONFIRMED",
    condition: "employment",
    exampleId: "entry",
    aiWritten: [],
    reason: "두 공고 모두 고용형태를 정규직으로 안내해요.",
    evidence: [
      { kind: "posting", sourceName: "기준 공고 · 고용형태", text: "고용형태: 정규직", asOf: "2026-11-20" },
      { kind: "posting", sourceName: "비교 공고 · 고용형태", text: "고용형태: 정규직", asOf: "2026-11-20" },
    ],
    questions: [],
  },
  {
    code: "CONFIRMED",
    aiWritten: [],
    exampleId: "location",
    condition: "location",
    reason: "공고에 적힌 근무지와 예시 사업장 자료의 주소가 인천 서해구로 일치해요. 서울 영등포구 본사와 다른 사업장이에요",
    evidence: [
      { kind: "posting", sourceName: "기준 공고 · 근무지", text: "근무지: 인천 서해구 물류센터", asOf: "2026-11-20" },
      { kind: "official", sourceName: "예시 사업장 자료 · 사업장 주소", text: "인천광역시 서해구 물류센터", asOf: "2026-10-31" },
      { kind: "official", sourceName: "예시 본사 자료 · 본사 주소", text: "서울특별시 영등포구", asOf: "2026-10-31" },
    ],
    questions: [],
  },
  {
    code: "NOT_COMPARABLE",
    aiWritten: [],
    exampleId: "pay",
    condition: "pay",
    reason: "예시 공시의 평균은 전체 직원의 급여예요. 이 직무의 제안 연봉을 알 수 있는 근거가 부족해요",
    evidence: [
      { kind: "posting", sourceName: "기준 공고 · 급여", text: "급여: 회사 내규에 따름", asOf: "2026-11-20" },
      { kind: "official", sourceName: "예시 공시 자료 · 전체 직원", text: "1인당 연평균 급여 6,200만 원", asOf: "2025-12-31" },
    ],
    questions: [
      "이 고객지원 직무의 기본 연봉 범위가 어떻게 되나요?",
      "연장근무 수당이나 성과급은 기본 연봉과 별도로 지급되나요?",
      "수습 기간에는 급여 기준이 달라지나요?",
    ],
  },
  {
    code: "NO_EVIDENCE",
    aiWritten: [],
    exampleId: "entry",
    condition: "pay",
    reason: "두 게시본에 급여 금액이 없고 대조할 공개 자료도 제공되지 않았어요",
    evidence: [
      { kind: "posting", sourceName: "기준 공고 · 급여", text: "급여: 회사 내규에 따름", asOf: "2026-11-20" },
      { kind: "posting", sourceName: "비교 공고 · 급여", text: "급여: 회사 내규에 따름", asOf: "2026-11-20" },
    ],
    questions: [
      "공고에 적힌 회사 내규에 따라 이 직무에는 어느 정도의 연봉이 적용되나요?",
      "연봉을 정할 때 경력이나 자격 기준이 어떻게 반영되나요?",
      "채용 과정 중 어느 시점에 연봉 범위를 확인할 수 있나요?",
    ],
  },
];
