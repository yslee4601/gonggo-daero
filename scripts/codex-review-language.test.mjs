import { describe, expect, it } from "vitest";
import { hasEnglishFinding } from "./codex-review-language.mjs";

describe("Codex 줄별 지적의 언어", () => {
  it.each([
    ["**Preserve title-to-detail comparisons for single-role postings**\nFor a posting such as `모집분야: 개발`, the title is omitted.", true],
    ["**근무지 표제를 유지하세요**\nThe title loses its role.", true],
    ["**<sub><sub>![P2 Badge](https://example.com/badge)</sub></sub> 표제를 유지하세요**\n`locationRoleLookup`에서 빈 줄 뒤의 직무가 사라집니다.\n\nUseful? React with 👍 / 👎.", false],
    ["**[P2] Keep headings**\n공고의 표제가 사라집니다.", true],
    ["PR CI에서 GitHub Actions 토큰이 거부됩니다.", false],
    ["Next.js App Router에서는 동작합니다.", false],
    ["src/engine/location.ts의 판정이 바뀝니다.", false],
    ["한국어 설명입니다.\n~~~~md\n~~~\nKeep this heading\n~~~~", false],
    ["한국어 설명입니다.\n````md\n~~~\n```` trailing text\nNot a finding\n`````\nActual English finding.", true],
    ["오류가 발생합니다.\n> TypeError: Cannot read properties of undefined", false],
    ["한국어 설명입니다.\n    Error: Cannot read properties of undefined", false],
    ["모집분야를 확인하세요.\n~~~ts\nreturn await readRole();\n~~~\nAGENTS.md reference: see the review instructions.", false],
  ])("본문과 제목만 검사한다 (%s)", (body, expected) => {
    expect(hasEnglishFinding(body)).toBe(expected);
  });
});
