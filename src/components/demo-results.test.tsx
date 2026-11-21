import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Verdict } from "@/types";
import { DemoResults } from "./demo-results";

const verdict: Verdict = {
  code: "NOT_COMPARABLE",
  condition: "pay",
  reason: "급여 기준이 달라요",
  questions: ["이 직무의 급여 범위는 얼마인가요?"],
  aiWritten: [],
  evidence: [
    { kind: "posting", sourceName: "공고", text: "내규에 따름", asOf: "2026-11-01" },
    { kind: "official", sourceName: "공시", text: "전체 평균", asOf: "2025-12-31",
      sourceUrl: "https://example.org/report" },
  ],
};

describe("판정 카드", () => {
  it("공고와 공식 자료 각각의 출처와 기준일을 표시한다", () => {
    const html = renderToStaticMarkup(<DemoResults verdict={verdict} />);
    expect(html).toContain('공고 · 공고 기준일 <time dateTime="2026-11-01">2026-11-01</time>');
    expect(html).toContain('<a href="https://example.org/report" target="_blank" rel="noreferrer">공시</a> · 자료 기준일 <time dateTime="2025-12-31">2025-12-31</time>');
    expect(html).not.toContain("AI가 만든 설명");
  });

  it("공고만 있으면 공개 자료의 날짜와 확인 완료 안내를 표시하지 않는다", () => {
    const html = renderToStaticMarkup(<DemoResults verdict={{
      ...verdict, code: "NO_EVIDENCE", evidence: [verdict.evidence[0]], questions: [],
    }} />);
    expect(html).toContain("④ 공개 근거 부족");
    expect(html).toContain("공고 기준일");
    expect(html).not.toContain("자료 기준일");
    expect(html).not.toContain("이 조건은 공고와 근거 자료에서 확인했어요");
  });

  it.each(["reason", "questions"])("AI가 작성한 %s에만 안내를 표시한다", (field) => {
    const html = renderToStaticMarkup(<DemoResults verdict={{ ...verdict, aiWritten: [field] }} />);
    const [card, questions] = html.split("<aside");
    expect(card.includes("AI가 만든 설명")).toBe(field === "reason");
    expect(questions.includes("AI가 만든 설명")).toBe(field === "questions");
  });
});

describe("① 근거로 확인의 안내", () => {
  const confirmed: Verdict = { ...verdict, code: "CONFIRMED", condition: "entry", questions: [] };

  it("공식 자료까지 대조한 ①에는 공고와 근거 자료에서 확인했다고 적는다", () => {
    const html = renderToStaticMarkup(<DemoResults verdict={confirmed} />);

    expect(html).toContain("이 조건은 공고와 근거 자료에서 확인했어요");
  });

  it("공고 문장만으로 확인한 ①에는 공식 자료와 대조했다고 적지 않는다", () => {
    const html = renderToStaticMarkup(
      <DemoResults verdict={{ ...confirmed, evidence: [verdict.evidence[0]] }} />,
    );

    expect(html).not.toContain("이 조건은 공고와 근거 자료에서 확인했어요");
    expect(html).toContain("이 조건은 공고에 적힌 표기로 확인했어요. 공식 자료와 대조한 것은 아니에요");
  });
});
