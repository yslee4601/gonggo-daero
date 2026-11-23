import { describe, expect, it } from "vitest";
import type { CompanyFact } from "@/types";
import { judgePosting } from "./judge-posting";

const factory = "경기도 화성시 만세구 마도면 청원산단5길 60 ㈜알피바이오 마도공장";
const office = "서울 강남구 삼성로 634 (삼성동) 8층";
const date = "2026-11-23";
const hq: CompanyFact = {
  key: "hq_address", value: office, level: "official", sourceName: "테스트 기업개황",
  sourceUrl: "https://example.com/profile", asOf: date, checkedBy: "테스트", checkedOn: date,
};
function postingResult(posting: string, candidates: unknown[] = [], comparison?: string, facts?: CompanyFact[]) {
  return judgePosting({ posting, comparison, condition: "location", asOf: date, facts }, {
    ask: async () => ({ candidates }),
  });
}

describe("잡코리아 근무지주소 칸", () => {
  it("AI가 첫 줄만 인용해도 붙여넣은 순서대로 화성과 서울을 알려 준다", async () => {
    const posting = ["근무지주소", "", factory + "지도보기", "", office + " 지도보기",
      "인근지하철", "부산 동구 중앙대로 1"].join("\n");
    const { verdict } = await postingResult(posting, [
      { source: "posting", where: "근무지", text: factory, sido: "경기", sigungu: "화성시 만세구", vague: "" },
    ]);
    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.evidence.map((e) => e.text)).toEqual([factory, office]);
    expect(verdict.headline).toContain("2곳");
    expect(verdict.questions[0]).toMatch(/화성.*서울.*(자리|직무)/);
  });
  it("한 줄만 복사하면 회사 정보에 나오는 다른 주소를 근무지로 더하지 않는다", async () => {
    const { verdict } = await postingResult(["근무지 주소", office, "기업 정보", factory].join("\n"));
    expect(verdict.evidence.map((e) => e.text)).toEqual([office]);
  });
  it("같은 구의 서로 다른 도로명 주소도 두 곳이다", async () => {
    const { verdict } = await postingResult(["근무지", office, "서울 강남구 테헤란로 21"].join("\n"));
    expect(verdict.headline).toContain("2곳");
    expect(verdict.evidence).toHaveLength(2);
  });
  it("두 게시본의 단일 근무지가 다르면 기존 불일치 판정을 유지한다", async () => {
    const { verdict } = await postingResult("근무지주소\n"+factory, [], "근무지주소\n"+office);
    expect(verdict.code).toBe("CONFLICT");
    expect(verdict.evidence).toHaveLength(2);
  });
  it("한 줄에 나란히 붙은 두 주소도 각 원문을 보존한다", async () => {
    const { verdict } = await postingResult("근무지주소: " + factory + " / " + office);
    expect(verdict.evidence.map((item) => item.text)).toEqual([factory, office]);
    expect(verdict.headline).toContain("2곳");
  });
  it("등록 기업에서 같은 구의 두 주소가 공식 자료와 맞으면 기존 ①을 보존한다", async () => {
    const { verdict } = await postingResult(["근무지", office, "서울 강남구 테헤란로 21"].join("\n"), [], undefined, [hq]);
    expect(verdict.code).toBe("CONFIRMED");
  });
  it.each([office, factory])("두 게시본이 같은 두 건물을 적으면 게시본 하나일 때와 동일한 질문을 낸다 (%s)", async (other) => {
    const posting = ["근무지주소", "서울 강남구 테헤란로 21", other].join("\n");
    const first = await postingResult(posting);
    const both = await postingResult(posting, [], posting);
    expect(both.verdict.code).toBe(first.verdict.code);
    expect(both.verdict.headline).toBe(first.verdict.headline);
    expect(both.verdict.questions).toEqual(first.verdict.questions);
    expect(both.verdict.evidence.length).toBe(4);
  });
  it.each([
    ["협의", " (근무지 협의)", hq, "NO_EVIDENCE"],
    ["본사", " (본사)", { ...hq, value: "경기도 용인시 처인구 중부대로 123" }, "CONFLICT"],
  ] as const)("주소와 함께 인용된 %s 표기를 보존한다", async (vague, suffix, fact, expected) => {
    const text = "서울 강남구 삼성로 634" + suffix;
    const { verdict } = await postingResult("근무지주소\n" + text, [
      { source: "posting", where: "근무지", text, sido: "서울", sigungu: "강남구", vague },
    ], undefined, [fact]);
    expect(verdict.code).toBe(expected);
    expect(verdict.questions.length).toBeGreaterThan(0);
  });
});
