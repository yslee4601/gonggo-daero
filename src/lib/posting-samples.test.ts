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
  { id: "kospo-intern", code: "NO_EVIDENCE", candidates: [
    { where: "제목", text: "한국남부발전(주) 2026년 하반기 체험형인턴 채용공고" },
  ] },
];

describe("실제 공고 발췌에서 판정까지", () => {
  const titleOnly = { source: "posting", where: "제목", text: "[경력] 26.08 임상팀 채용", value: "표기없음" };
  const employment = (posting: string, comparison?: string) => judgePosting(
    { posting, comparison, condition: "employment", asOf: "2026-11-23" },
    { ask: async () => ({ candidates: [titleOnly] }) },
  );

  it("제목만 추출해도 모집부문에 명시한 정규직을 원문 그대로 확인한다", async () => {
    const sample = postingSamples.find((item) => item.id === "taejoon")!;
    const { verdict } = await employment(sample.posting);
    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.headline).toBe("정규직");
    expect(verdict.evidence.map((item) => item.text)).toContain("모집부문 임상팀(정규직)");
  });

  it("다른 직무의 전환·우대나 다른 게시본이 있으면 한 줄로 전체 공고를 확정하지 않는다", async () => {
    const line = "모집부문 임상팀(정규직)";
    for (const [body, comparison] of [
      [line + "\n영업팀 채용 후 전환 여부 협의", ""],
      [line + "\n영업팀(계약직)", ""],
      ["모집부문 임상팀(정규직 전환 가능)", ""],
      ["모집부문 임상팀(정규직) 경력자 우대", ""],
      [line, "영업팀 계약직"],
    ]) {
      expect((await employment(titleOnly.text + "\n" + body, comparison)).verdict.code).toBe("NO_EVIDENCE");
    }
  });

  it("회사 이름과 무관하게 다른 모집분야의 계약직도 같은 원문 규칙으로 확인한다", async () => {
    const text = "모집분야: 품질관리팀 (계약직)";
    const { verdict } = await employment(titleOnly.text + "\n" + text);
    expect(verdict.headline).toContain("계약직");
    expect(verdict.evidence.map((item) => item.text)).toContain(text);
  });
  it("메뉴의 모든 실제 공고에 기본 조건 판정 검증이 있다", () => {
    expect(postingSamples.map((item) => item.id).sort()).toEqual(cases.map((item) => item.id).sort());
  });

  it.each(cases)("$id 원문 문장으로 $code 판정", async ({ id, code, candidates }) => {
    const sample = postingSamples.find((item) => item.id === id)!;
    const result = await judgePosting(
      { posting: sample.posting, asOf: sample.collectedOn, condition: sample.condition },
      { ask: async () => ({ candidates: candidates.map((item) => ({ ...item, source: "posting" })) }) },
    );
    expect(result.aiFailed).toBe(false);
    expect(result.verdict.code).toBe(code);
    if (sample.condition === "pay") expect(result.verdict.evidence).toEqual([]);
    else expect(result.verdict.evidence.some((item) => sample.posting.includes(item.text))).toBe(true);
  });
});
