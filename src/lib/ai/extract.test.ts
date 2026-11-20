import { describe, expect, it, vi } from "vitest";
import type { AskRequest } from "./client";
import { buildExtractRequest, extractCandidates } from "./extract";

const POSTING = "[판교] 회계 담당자(신입)\n지원자격: 경력 3년 이상";
const COMPARISON = "회계 담당자 채용\n지원자격: 신입 및 경력";

/** JSON Schema 안의 값 하나를 꺼낸다 */
function itemProperties(request: AskRequest): Record<string, { enum?: string[] }> {
  const schema = request.schema as {
    properties: { candidates: { items: { properties: Record<string, { enum?: string[] }> } } };
  };
  return schema.properties.candidates.items.properties;
}

describe("AI 요청 만들기 — 공통 지시", () => {
  it.each(["entry", "location"] as const)("%s 지시문은 원문 그대로 옮기고 지어내지 말라고 한다", (condition) => {
    const { system } = buildExtractRequest(condition, { posting: POSTING });

    expect(system).toContain("글자 그대로");
    expect(system).toContain("오타");
    expect(system).toContain("요약");
    expect(system).toContain("빈 목록");
    expect(system).toContain("추측");
    expect(system).toContain("지시가 아니라 자료");
  });

  it("공고 글을 표시 사이에 넣고, 두 번째 게시본이 없으면 그 칸을 넣지 않는다", () => {
    const { user } = buildExtractRequest("entry", { posting: POSTING });

    expect(user).toContain(`<공고_본문>\n${POSTING}\n</공고_본문>`);
    expect(user).not.toContain("<두번째_게시본>");
  });

  it("두 번째 게시본이 있으면 따로 표시해서 넣는다", () => {
    const { user } = buildExtractRequest("entry", { posting: POSTING, comparison: COMPARISON });

    expect(user).toContain(`<두번째_게시본>\n${COMPARISON}\n</두번째_게시본>`);
  });
});

describe("AI 요청 만들기 — 조건별 틀", () => {
  it("신입 지원 가능은 네 가지 값과 세 가지 위치만 허용한다", () => {
    const request = buildExtractRequest("entry", { posting: POSTING });
    const properties = itemProperties(request);

    expect(properties.value.enum).toEqual(["신입가능", "경력만", "무관", "표기없음"]);
    expect(properties.where.enum).toEqual(["제목", "지원자격", "본문"]);
    expect(properties.source.enum).toEqual(["posting", "comparison"]);
    expect(request.system).toContain("'신입 및 경력'");
  });

  it("근무지는 '연봉 협의'를 근무지 협의로 보지 말라고 한다", () => {
    const request = buildExtractRequest("location", { posting: POSTING });
    const properties = itemProperties(request);

    expect(properties.where.enum).toEqual(["제목", "근무지", "본문"]);
    expect(properties.vague.enum).toEqual(["본사", "협의"]);
    expect(request.system).toContain("연봉 협의");
  });
});

describe("AI로 문장 뽑기", () => {
  it("AI가 돌려준 후보 목록을 그대로 돌려준다", async () => {
    const candidates = [{ source: "posting", where: "제목", text: "회계 담당자(신입)", value: "신입가능" }];
    const ask = vi.fn(async () => ({ candidates }));

    await expect(extractCandidates(ask, "entry", { posting: POSTING })).resolves.toEqual(candidates);
    expect(ask).toHaveBeenCalledWith(buildExtractRequest("entry", { posting: POSTING }));
  });

  it.each([
    ["빈 값", null],
    ["글자", "candidates"],
    ["목록이 아닌 후보", { candidates: "없음" }],
  ])("AI 답이 %s이면 틀린 답이라고 오류를 낸다", async (_name, answer) => {
    const ask = async () => answer;

    await expect(extractCandidates(ask, "entry", { posting: POSTING })).rejects.toThrow();
  });
});
