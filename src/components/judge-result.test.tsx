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
  company: { status: "none" },
};

describe("판정과 함께 알리는 글", () => {
  it("AI가 한 일과 코드가 한 일을 나눠 적는다", () => {
    expect(describeNotes(quiet, "entry")).toEqual([
      "공고에서 문장을 찾는 일은 AI가 했어요. 찾은 문장이 공고에 그대로 있는지 확인하고 판정한 것은 정해진 규칙(코드)이에요.",
    ]);
  });

  it("가린 연락처가 있으면 종류별 개수를 적는다", () => {
    const lines = describeNotes({ ...quiet, masked: { phone: 2, email: 1, name: 0 } }, "entry");

    expect(lines).toContain("AI에 보내기 전에 전화번호 2개, 이메일 1개를 가렸어요.");
  });

  it("이름만 가렸으면 이름만 적는다", () => {
    const lines = describeNotes({ ...quiet, masked: { phone: 0, email: 0, name: 1 } }, "entry");

    expect(lines).toContain("AI에 보내기 전에 담당자 이름 1개를 가렸어요.");
  });

  it("가린 것이 없으면 가렸다는 글을 적지 않는다", () => {
    expect(describeNotes(quiet, "entry").join(" ")).not.toContain("가렸어요");
  });

  it("쓰지 않은 문장이 있으면 몇 개인지 적는다", () => {
    const lines = describeNotes({ ...quiet, discarded: 2 }, "entry");

    expect(lines).toContain(
      "AI가 찾은 문장 가운데 2개는 공고에 그대로 있지 않거나 값이 맞지 않아 쓰지 않았어요.",
    );
  });

  it("AI가 읽지 못했으면 AI가 문장을 찾았다고 적지 않는다", () => {
    const lines = describeNotes({ ...quiet, aiFailed: true, masked: { phone: 1, email: 0, name: 0 } }, "entry");

    expect(lines.join(" ")).not.toContain("찾는 일은 AI가 했어요");
    expect(lines).toContain("AI에 보내기 전에 전화번호 1개를 가렸어요.");
  });

  it("글이 너무 길어 AI에 보내지 않았으면 가렸다는 글도 적지 않는다", () => {
    const lines = describeNotes({ ...quiet, tooLong: true, masked: { phone: 1, email: 0, name: 0 } }, "entry");

    expect(lines).toEqual([]);
  });
});

// 회사 이름은 지어낸 것이다.
const CANDIDATES: JudgeNotes["company"] = {
  status: "candidates",
  candidates: [
    { id: "ganada", name: "가나다전자" },
    { id: "ramaba", name: "라마바화학" },
  ],
};
const AI_LINE =
  "공고에서 문장을 찾는 일은 AI가 했어요. 찾은 문장이 공고에 그대로 있는지 확인하고 판정한 것은 정해진 규칙(코드)이에요.";
const NONE_LINE =
  "이 회사의 공식 주소는 공고대로에 미리 등록되어 있지 않아요.";
const LOCATION_LINE = "근무지 칸의 도로명 주소와 AI가 인용한 문장을 공고 원문에서 확인하고, 정해진 규칙으로 판정했어요.";

describe("판정과 함께 알리는 글 — 어느 회사와 대조했나", () => {
  it("고른 회사와 대조했으면 그 회사 이름을 적는다", () => {
    const lines = describeNotes(
      { ...quiet, company: { status: "matched", id: "ganada", name: "가나다전자", by: "chosen" } },
      "location",
    );

    expect(lines).toEqual([LOCATION_LINE, "고른 회사 '가나다전자'의 공식 자료를 찾았어요."]);
  });

  it("고를 후보가 있으면 알리는 글에는 회사 줄을 적지 않는다 (회사 고르기 묶음에서 알린다)", () => {
    const lines = describeNotes({ ...quiet, company: CANDIDATES }, "location");

    expect(lines).toEqual([LOCATION_LINE]);
  });

  it("회사를 찾지 못했으면 그렇게 적는다", () => {
    expect(describeNotes(quiet, "location")).toEqual([LOCATION_LINE, NONE_LINE]);
  });

  it("회사 줄은 AI가 한 일 바로 다음, 가린 연락처 앞에 온다", () => {
    const lines = describeNotes({ ...quiet, masked: { phone: 1, email: 0, name: 0 } }, "location");

    expect(lines).toEqual([LOCATION_LINE, NONE_LINE, "AI에 보내기 전에 전화번호 1개를 가렸어요."]);
  });

  it("신입 지원 가능 판정에는 회사 줄을 적지 않는다", () => {
    const lines = describeNotes(
      { ...quiet, company: { status: "matched", id: "ganada", name: "가나다전자", by: "chosen" } },
      "entry",
    );

    expect(lines.join(" ")).not.toContain("가나다전자");
    expect(lines).toEqual([AI_LINE]);
  });

  it("AI가 읽지 못했으면 회사 줄을 적지 않는다", () => {
    expect(describeNotes({ ...quiet, aiFailed: true }, "location").join(" ")).not.toContain("회사");
  });

  it("글이 너무 길면 회사 줄도 적지 않는다", () => {
    expect(describeNotes({ ...quiet, tooLong: true }, "location")).toEqual([]);
  });
});

describe("판정 결과 화면", () => {
  it("이미지로 입력한 공고에서만 판독한 글의 출처를 표시한다", () => {
    const source = "이미지에서 읽은 글";
    expect(renderToStaticMarkup(<JudgeResult verdict={verdict} notes={quiet} fromImage />)).toContain(source);
    expect(renderToStaticMarkup(<JudgeResult verdict={verdict} notes={quiet} />)).not.toContain(source);
  });
  it("판정, 이유, 공고 문장, 질문을 보여 준다", () => {
    const html = renderToStaticMarkup(<JudgeResult verdict={verdict} notes={quiet} />);

    expect(html).toContain("② 출처 간 불일치");
    expect(html).toContain("공고 안에서 표기가 서로 다릅니다.");
    expect(html).toContain("지원자격: 경력 3년 이상");
    expect(html).toContain("신입도 지원할 수 있나요?");
  });

  it("판정에 첫 줄이 있으면 판정 이름보다 먼저 보여 준다", () => {
    const html = renderToStaticMarkup(
      <JudgeResult verdict={{ ...verdict, headline: "신입 지원 여부가 다르게 적혀 있어요" }} notes={quiet} />,
    );

    expect(html.indexOf("신입 지원 여부가 다르게 적혀 있어요")).toBeGreaterThan(-1);
    expect(html.indexOf("신입 지원 여부가 다르게 적혀 있어요")).toBeLessThan(html.indexOf("② 출처 간 불일치"));
  });

  it("알리는 글을 판정 아래에 적는다", () => {
    const html = renderToStaticMarkup(
      <JudgeResult verdict={verdict} notes={{ ...quiet, masked: { phone: 1, email: 0, name: 0 } }} />,
    );

    expect(html).toContain("찾는 일은 AI가 했어요");
    expect(html).toContain("AI에 보내기 전에 전화번호 1개를 가렸어요.");
  });

  it("근무지 판정이면 어느 회사와 대조했는지 적는다", () => {
    const location: Verdict = { ...verdict, condition: "location" };
    const html = renderToStaticMarkup(
      <JudgeResult
        verdict={location}
        notes={{ ...quiet, company: { status: "matched", id: "ganada", name: "가나다전자", by: "chosen" } }}
      />,
    );

    expect(html).toContain("고른 회사 &#x27;가나다전자&#x27;의 공식 자료를 찾았어요.");
  });

  it("신입 지원 가능 판정이면 회사 줄을 적지 않는다", () => {
    const html = renderToStaticMarkup(<JudgeResult verdict={verdict} notes={quiet} />);

    expect(html).not.toContain("회사 목록에서");
  });
});

const location: Verdict = { ...verdict, condition: "location", code: "NO_EVIDENCE" };
const CHOICE_TITLE = "어느 회사의 채용공고인가요?";
const CHOICE_TEXT =
  "공고 글에 아래 회사 이름이 보여요. 맞는 회사를 고르면 그 회사의 공식 자료와 대조해요. 지금 판정은 공식 자료 없이 낸 것이에요.";
const choose = () => {};

/** 후보 선택과 다시 고르기 영역 안의 단추만 검사한다. */
function buttons(html: string): string[] {
  const companyControls = html.match(/<section class="demo-surface company-choice"[\s\S]*?<\/section>|<div class="review-note">[\s\S]*?<\/div>/g) ?? [];
  return companyControls.join("").match(/<button\b[^>]*>[\s\S]*?<\/button>/g) ?? [];
}

describe("판정 결과 화면 — 회사 고르기", () => {
  it("근무지 판정에 후보가 있으면 제목, 설명, 후보 이름 단추를 보여 준다", () => {
    const html = renderToStaticMarkup(
      <JudgeResult verdict={location} notes={{ ...quiet, company: CANDIDATES }} onChooseCompany={choose} />,
    );

    expect(html).toContain(CHOICE_TITLE);
    expect(html).toContain(CHOICE_TEXT);
    expect(html).toContain("이 가운데 없으면 고르지 않아도 돼요.");
    const names = buttons(html).filter((tag) => /가나다전자|라마바화학/.test(tag));
    expect(names).toHaveLength(2);
    for (const tag of names) {
      expect(tag).toContain('type="button"');
      expect(tag).not.toContain("disabled");
    }
    // 목록 순서대로
    expect(html.indexOf(">가나다전자<")).toBeLessThan(html.indexOf(">라마바화학<"));
  });

  it("고를 함수가 없으면 단추 없이 글만 보여 준다", () => {
    const html = renderToStaticMarkup(<JudgeResult verdict={location} notes={{ ...quiet, company: CANDIDATES }} />);

    expect(html).toContain(CHOICE_TITLE);
    expect(html).toContain("가나다전자");
    expect(html).toContain("라마바화학");
    expect(buttons(html)).toEqual([]);
  });

  it("고른 회사가 있으면 그 줄과 '회사 다시 고르기' 단추를 보여 준다", () => {
    const html = renderToStaticMarkup(
      <JudgeResult
        verdict={location}
        notes={{ ...quiet, company: { status: "matched", id: "ganada", name: "가나다전자", by: "chosen" } }}
        onChooseCompany={choose}
      />,
    );

    expect(html).toContain("고른 회사 &#x27;가나다전자&#x27;의 공식 자료를 찾았어요.");
    expect(buttons(html).some((tag) => tag.includes("회사 다시 고르기"))).toBe(true);
    expect(html).not.toContain(CHOICE_TITLE);
  });

  it("회사를 찾지 못했으면 지금의 안내만 보이고 단추는 없다", () => {
    const html = renderToStaticMarkup(<JudgeResult verdict={location} notes={quiet} onChooseCompany={choose} />);

    expect(html).toContain(NONE_LINE);
    expect(html).not.toContain(CHOICE_TITLE);
    expect(buttons(html)).toEqual([]);
  });

  it.each(["entry", "employment"] as const)("%s 조건에는 후보가 있어도 회사 고르기가 나오지 않는다", (condition) => {
    const html = renderToStaticMarkup(
      <JudgeResult verdict={{ ...verdict, condition }} notes={{ ...quiet, company: CANDIDATES }} onChooseCompany={choose} />,
    );

    expect(html).not.toContain(CHOICE_TITLE);
    expect(html).not.toContain("가나다전자");
  });

  it("보수 조건에서 공식 자료를 연결할 회사를 고를 수 있다", () => {
    const html = renderToStaticMarkup(
      <JudgeResult verdict={{ ...verdict, condition: "pay" }} notes={{ ...quiet, company: CANDIDATES }} onChooseCompany={choose} />,
    );

    expect(html).toContain(CHOICE_TITLE);
    expect(buttons(html).some((tag) => tag.includes("가나다전자"))).toBe(true);
  });

  it("AI가 읽지 못했으면 회사 고르기가 나오지 않는다", () => {
    const html = renderToStaticMarkup(
      <JudgeResult
        verdict={location}
        notes={{ ...quiet, aiFailed: true, company: CANDIDATES }}
        onChooseCompany={choose}
      />,
    );

    expect(html).not.toContain(CHOICE_TITLE);
    expect(html).not.toContain("가나다전자");
  });

  it("글이 너무 길면 회사 고르기가 나오지 않는다", () => {
    const html = renderToStaticMarkup(
      <JudgeResult
        verdict={location}
        notes={{ ...quiet, tooLong: true, company: CANDIDATES }}
        onChooseCompany={choose}
      />,
    );

    expect(html).not.toContain(CHOICE_TITLE);
  });

  it("판정을 다시 받는 동안(busy)에는 후보 단추를 잠근다", () => {
    const html = renderToStaticMarkup(
      <JudgeResult verdict={location} notes={{ ...quiet, company: CANDIDATES }} onChooseCompany={choose} busy />,
    );

    const tags = buttons(html);
    expect(tags).toHaveLength(2);
    for (const tag of tags) {
      expect(tag).toContain("disabled");
      expect(tag).toContain('aria-busy="true"');
    }
  });

  it("판정을 다시 받는 동안(busy)에는 '회사 다시 고르기' 단추도 잠근다", () => {
    const html = renderToStaticMarkup(
      <JudgeResult
        verdict={location}
        notes={{ ...quiet, company: { status: "matched", id: "ganada", name: "가나다전자", by: "chosen" } }}
        onChooseCompany={choose}
        busy
      />,
    );

    const again = buttons(html).find((tag) => tag.includes("회사 다시 고르기"));
    expect(again).toContain("disabled");
    expect(again).toContain('aria-busy="true"');
  });

  it("다시 받지 못했으면 결과 화면 안에 실패 안내를 보여 준다", () => {
    const html = renderToStaticMarkup(
      <JudgeResult
        verdict={location}
        notes={{ ...quiet, company: CANDIDATES }}
        onChooseCompany={choose}
        error="판정하지 못했어요. 잠시 뒤 다시 시도해 주세요."
      />,
    );

    expect(html).toContain('<p class="field-error" role="alert">판정하지 못했어요. 잠시 뒤 다시 시도해 주세요.</p>');
    expect(html).toContain(CHOICE_TITLE);
  });
});
