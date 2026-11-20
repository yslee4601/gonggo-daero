import { describe, expect, it } from "vitest";
import { MAX_INPUT_LENGTH, NOT_READY_MESSAGE, parseJudgeRequest } from "./judge-request";

// 공고 글은 지어낸 것이다.
const POSTING = "[판교] 회계 담당자(신입)\n지원자격: 경력 3년 이상";

describe("판정 요청 읽기 — 받는 것", () => {
  it("공고 글과 조건이 있으면 그대로 읽는다", () => {
    expect(parseJudgeRequest({ posting: POSTING, condition: "entry" })).toEqual({
      ok: true,
      value: { posting: POSTING, condition: "entry" },
    });
  });

  it("두 번째 게시본이 있으면 함께 읽는다", () => {
    expect(
      parseJudgeRequest({ posting: POSTING, comparison: "지원자격: 신입 및 경력", condition: "location" }),
    ).toEqual({
      ok: true,
      value: { posting: POSTING, comparison: "지원자격: 신입 및 경력", condition: "location" },
    });
  });

  it("고용형태·전환 조건도 받는다", () => {
    expect(parseJudgeRequest({ posting: POSTING, condition: "employment" })).toEqual({
      ok: true,
      value: { posting: POSTING, condition: "employment" },
    });
  });

  it("두 번째 게시본이 공백뿐이면 없는 것으로 본다", () => {
    const result = parseJudgeRequest({ posting: POSTING, comparison: "  \n ", condition: "entry" });

    expect(result).toEqual({ ok: true, value: { posting: POSTING, condition: "entry" } });
  });

  it("빈 공고 글도 받는다 (판정에서 근거 부족으로 처리한다)", () => {
    expect(parseJudgeRequest({ posting: "", condition: "entry" })).toEqual({
      ok: true,
      value: { posting: "", condition: "entry" },
    });
  });

  it("모르는 항목은 무시한다", () => {
    const result = parseJudgeRequest({ posting: POSTING, condition: "entry", company: "example-co", asOf: "2000-01-01" });

    expect(result).toEqual({ ok: true, value: { posting: POSTING, condition: "entry" } });
  });

  it("고른 회사(companyId)가 있으면 함께 읽는다", () => {
    expect(parseJudgeRequest({ posting: POSTING, condition: "location", companyId: "example-co" })).toEqual({
      ok: true,
      value: { posting: POSTING, condition: "location", companyId: "example-co" },
    });
  });

  it.each([
    ["없으면", undefined],
    ["null이면", null],
  ])("고른 회사가 %s 고르지 않은 것으로 본다", (_name, companyId) => {
    expect(parseJudgeRequest({ posting: POSTING, condition: "entry", companyId })).toEqual({
      ok: true,
      value: { posting: POSTING, condition: "entry" },
    });
  });

  it("딱 64자인 회사 id는 받는다", () => {
    const companyId = "a".repeat(64);

    expect(parseJudgeRequest({ posting: POSTING, condition: "entry", companyId })).toMatchObject({
      ok: true,
      value: { companyId },
    });
  });

  it("딱 30,000자인 글은 받는다", () => {
    const result = parseJudgeRequest({ posting: "가".repeat(MAX_INPUT_LENGTH), condition: "entry" });

    expect(MAX_INPUT_LENGTH).toBe(30_000);
    expect(result.ok).toBe(true);
  });
});

describe("판정 요청 읽기 — 거절하는 것", () => {
  it.each([
    ["빈 값", null],
    ["목록", [POSTING]],
    ["글자", POSTING],
    ["숫자", 3],
  ])("본문이 객체가 아니라 %s이면 400이다", (_name, body) => {
    const result = parseJudgeRequest(body);

    expect(result).toMatchObject({ ok: false, status: 400 });
  });

  it.each([
    ["없으면", { condition: "entry" }],
    ["글자가 아니면", { posting: 123, condition: "entry" }],
  ])("공고 글이 %s 400이다", (_name, body) => {
    expect(parseJudgeRequest(body)).toMatchObject({ ok: false, status: 400 });
  });

  it("두 번째 게시본이 글자가 아니면 400이다", () => {
    const result = parseJudgeRequest({ posting: POSTING, comparison: ["글"], condition: "entry" });

    expect(result).toMatchObject({ ok: false, status: 400 });
  });

  it.each([
    ["숫자", 3],
    ["빈 글자", ""],
    ["대문자", "Example-co"],
    ["한글", "예시"],
    ["하이픈으로 시작하는 글자", "-example"],
    ["하이픈 두 개", "example--co"],
    ["경로 글자", "../secret"],
    ["65자", "a".repeat(65)],
  ])("고른 회사가 %s이면 400이고 화면을 새로 고치라고 한다", (_name, companyId) => {
    expect(parseJudgeRequest({ posting: POSTING, condition: "location", companyId })).toEqual({
      ok: false,
      status: 400,
      message: "고른 회사를 읽지 못했습니다. 화면을 새로 고친 뒤 다시 시도해 주세요.",
    });
  });

  it.each([
    ["없으면", undefined],
    ["모르는 값이면", "salary"],
    ["대문자면", "ENTRY"],
  ])("조건이 %s 400이다", (_name, condition) => {
    expect(parseJudgeRequest({ posting: POSTING, condition })).toMatchObject({ ok: false, status: 400 });
  });

  it("보수 조건은 아직 준비 중이라 422이고 볼 수 있는 조건을 알려 준다", () => {
    expect(parseJudgeRequest({ posting: POSTING, condition: "pay" })).toEqual({
      ok: false,
      status: 422,
      message: NOT_READY_MESSAGE,
    });
    expect(NOT_READY_MESSAGE).toBe(
      "이 조건은 아직 준비 중입니다. 지금은 '신입 지원 가능', '실제 근무지', '고용형태·전환'을 볼 수 있습니다.",
    );
  });

  it.each([
    ["공고 글", { posting: "가".repeat(MAX_INPUT_LENGTH + 1), condition: "entry" }],
    ["두 번째 게시본", { posting: POSTING, comparison: "가".repeat(MAX_INPUT_LENGTH + 1), condition: "entry" }],
  ])("%s이 30,000자를 넘으면 400이고 공고 본문만 붙여 넣으라고 한다", (_name, body) => {
    const result = parseJudgeRequest(body);

    expect(result).toMatchObject({ ok: false, status: 400 });
    expect(result.ok === false && result.message).toContain("공고 본문만");
  });

  it("거절 메시지는 모두 한국어 문장이다", () => {
    const failures = [null, { condition: "entry" }, { posting: POSTING, condition: "x" }].map(parseJudgeRequest);

    for (const result of failures) {
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.message).toMatch(/[가-힣]/);
        expect(result.message).toMatch(/[.요다]\s*$/);
      }
    }
  });
});
