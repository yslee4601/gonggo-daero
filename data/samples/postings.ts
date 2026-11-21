import type { Condition } from "@/types";

export interface PostingSample {
  id: string;
  title: string;
  posting: string;
  condition: Condition;
  url: string;
  collectedOn: string;
  status: string;
}

export const postingSamples: readonly PostingSample[] = [
  {
    id: "fadu",
    title: "파두 · SSD Product Enablement",
    condition: "entry",
    posting: "SSD Product Enablement\n경력사항\n경력 무관\n자격 요건\n신입 또는 경력 10년 이내\n근무지\nFADU 본사 서울특별시 강남구 학동로 343, 16-18F",
    url: "https://careers.fadu.io/ko/o/165374",
    collectedOn: "2026-11-20",
    status: "접수 상태는 원문 확인"
  },
  {
    id: "taejoon",
    title: "태준제약 · 임상팀",
    condition: "entry",
    posting: "[경력] 26.08 임상팀 채용\n모집부문 임상팀(정규직)\n구분 : 신입경력",
    url: "https://only.recruiter.co.kr/app/jobnotice/view?jobnoticeSn=263139&systemKindCode=MRS2",
    collectedOn: "2026-11-21",
    status: "2026-09-02 접수 마감"
  },
  {
    id: "pha",
    title: "피에이치에이 · 레이더 S/W개발",
    condition: "location",
    posting: "[피에이치에이] 레이더 S/W개발 경력 수시채용\n경력사항\n경력 3년 이상\n고용형태\n정규직\n근무지\nPHA 수원연구소 대한민국 경기도 수원시 영통구 광교로 156, 광교비즈니스센터 8층",
    url: "https://phcgroup.career.greetinghr.com/ko/o/243629",
    collectedOn: "2026-11-20",
    status: "접수 상태는 원문 확인"
  },
  {
    id: "kospo",
    title: "한국남부발전 · 체험형인턴",
    condition: "location",
    posting: "한국남부발전(주) 2026년 하반기 체험형인턴 채용공고\n채용구분\n신입\n고용형태\n청년인턴(체험형)\n근무지\n인천,부산,강원,경북,경남,제주,세종",
    url: "https://job.alio.go.kr/recruitview.do?idx=306325",
    collectedOn: "2026-11-20",
    status: "2026-11-11 접수 마감 · 여러 모집단위"
  }
];
