import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { JudgeNotes } from "@/lib/judge-api";
import type { Verdict } from "@/types";
import { describeNotes, JudgeResult } from "./judge-result";

const verdict: Verdict = {
  condition: "entry",
  code: "CONFLICT",
  reason: "제목은 '신입가능', 지원자격은 '경력만'입니다. 공고 안에서 표기가 서로 다릅니다.",
  evidence: [
    { kind: "posting", text: "회계 담당자(신입)", sourceName: "공고 본문(붙여넣은 글)", asOf: "2026-11-21" },
    { kind: "posting", text: "지원자격: 경력 3년 이상", sourceName: "공고 본문(붙여넣은 글)", asOf: "2026-11-21" },
  ],
  questions: ["제목은 신입가능, 지원자격은 경력만으로 되어 있는데, 신입도 지원할 수 있나요?"],
  aiWritten: [],
};

const quiet: JudgeNotes = {
  masked: { phone: 0, email: 0, name: 0 },
  discarded: 0,
  aiFailed: false,
  tooLong: false,
};

describe("판정과 함께 알리는 글", () => {
  it("AI가 한 일과 코드가 한 일을 나눠 적는다", () => {
    expect(describeNotes(quiet)).toEqual([
      "공고에서 문장을 찾는 일은 AI가 했어요. 찾은 문장이 공고에 그대로 있는지 확인하고 판정한 것은 정해진 규칙(코드)이에요.",
    ]);
  });

  it("가린 연락처가 있으면 종류별 개수를 적는다", () => {
    const lines = describeNotes({ ...quiet, masked: { phone: 2, email: 1, name: 0 } });

    expect(lines).toContain("AI에 보내기 전에 전화번호 2개, 이메일 1개를 가렸어요.");
  });

  it("이름만 가렸으면 이름만 적는다", () => {
    const lines = describeNotes({ ...quiet, masked: { phone: 0, email: 0, name: 1 } });

    expect(lines).toContain("AI에 보내기 전에 담당자 이름 1개를 가렸어요.");
  });

  it("가린 것이 없으면 가렸다는 글을 적지 않는다", () => {
    expect(describeNotes(quiet).join(" ")).not.toContain("가렸어요");
  });

  it("쓰지 않은 문장이 있으면 몇 개인지 적는다", () => {
    const lines = describeNotes({ ...quiet, discarded: 2 });

    expect(lines).toContain(
      "AI가 찾은 문장 가운데 2개는 공고에 그대로 있지 않거나 값이 맞지 않아 쓰지 않았어요.",
    );
  });

  it("AI가 읽지 못했으면 AI가 문장을 찾았다고 적지 않는다", () => {
    const lines = describeNotes({ ...quiet, aiFailed: true, masked: { phone: 1, email: 0, name: 0 } });

    expect(lines.join(" ")).not.toContain("찾는 일은 AI가 했어요");
    expect(lines).toContain("AI에 보내기 전에 전화번호 1개를 가렸어요.");
  });

  it("글이 너무 길어 AI에 보내지 않았으면 가렸다는 글도 적지 않는다", () => {
    const lines = describeNotes({ ...quiet, tooLong: true, masked: { phone: 1, email: 0, name: 0 } });

    expect(lines).toEqual([]);
  });
});

describe("판정 결과 화면", () => {
  it("판정, 이유, 공고 문장, 질문을 보여 준다", () => {
    const html = renderToStaticMarkup(<JudgeResult verdict={verdict} notes={quiet} />);

    expect(html).toContain("② 출처 간 불일치");
    expect(html).toContain("공고 안에서 표기가 서로 다릅니다.");
    expect(html).toContain("지원자격: 경력 3년 이상");
    expect(html).toContain("신입도 지원할 수 있나요?");
  });

  it("알리는 글을 판정 아래에 적는다", () => {
    const html = renderToStaticMarkup(
      <JudgeResult verdict={verdict} notes={{ ...quiet, masked: { phone: 1, email: 0, name: 0 } }} />,
    );

    expect(html).toContain("찾는 일은 AI가 했어요");
    expect(html).toContain("AI에 보내기 전에 전화번호 1개를 가렸어요.");
  });
});
