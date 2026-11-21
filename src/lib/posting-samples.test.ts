import { describe, expect, it } from "vitest";
import { postingSamples } from "../../data/samples/postings";
import { judgePosting } from "./judge-posting";

const cases = [
  { id: "fadu", code: "CONFIRMED", candidates: [
    { where: "지원자격", text: "경력 무관", value: "무관" },
    { where: "지원자격", text: "신입 또는 경력 10년 이내", value: "신입가능" },
  ] },
  { id: "taejoon", code: "CONFLICT", candidates: [
    { where: "제목", text: "[경력] 26.08 임상팀 채용", value: "경력만" },
    { where: "지원자격", text: "구분 : 신입경력", value: "신입가능" },
  ] },
  { id: "pha", code: "NO_EVIDENCE", candidates: [
    { where: "근무지", text: "PHA 수원연구소 대한민국 경기도 수원시 영통구 광교로 156, 광교비즈니스센터 8층", sido: "경기도", sigungu: "수원시 영통구" },
  ] },
];

describe("실제 공고 발췌에서 판정까지", () => {
  it("메뉴의 모든 실제 공고에 기본 조건 판정 검증이 있다", () => {
    expect(postingSamples.map((item) => item.id).sort()).toEqual(cases.map((item) => item.id).sort());
  });

  it.each(cases)("$id 원문 문장으로 $code 판정", async ({ id, code, candidates }) => {
    const sample = postingSamples.find((item) => item.id === id)!;
    const result = await judgePosting(
      { posting: sample.posting, asOf: sample.collectedOn, condition: sample.condition as "entry" | "location" },
      { ask: async () => ({ candidates: candidates.map((item) => ({ ...item, source: "posting" })) }) },
    );
    expect(result.aiFailed).toBe(false);
    expect(result.verdict.code).toBe(code);
    expect(result.verdict.evidence.some((item) => sample.posting.includes(item.text))).toBe(true);
  });
});
