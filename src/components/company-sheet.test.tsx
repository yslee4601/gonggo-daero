import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import type { Verdict } from "@/types";
import { CompanySheet } from "./company-sheet";

it("②를 인쇄할 때 공식 주소와 일치하는 제목뿐 아니라 어긋나는 본문 원문도 끝까지 남긴다", () => {
  const workplace = "직무 안내 ".repeat(25) + "근무지: 서울 강남구";
  const verdict: Verdict = {
    condition: "location", code: "CONFLICT", reason: "근무지 표기가 서로 다릅니다.",
    questions: [], aiWritten: [], evidence: [
      { kind: "posting", sourceName: "공고 제목", text: "성남 회계 담당", asOf: "2026-11-20" },
      { kind: "posting", sourceName: "공고 본문", text: workplace, asOf: "2026-11-20" },
      { kind: "official", sourceName: "사업장 자료", text: "경기 성남시 분당구", asOf: "2026-10-31" },
    ],
  };
  const html = renderToStaticMarkup(<CompanySheet verdict={verdict} title="회계 담당" />);
  for (const item of verdict.evidence) expect(html).toContain(`<blockquote>${item.text}</blockquote>`);
});
