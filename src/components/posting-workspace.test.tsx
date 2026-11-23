import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PostingWorkspace } from "./posting-workspace";

describe("공고 입력 화면", () => {
  it("처음에는 연습용 공고와 네 가지 조건, 직접 입력할 수 있는 단추가 보인다", () => {
    const html = renderToStaticMarkup(<PostingWorkspace />);

    expect(html).toContain("기준 공고");
    for (const title of ["신입 지원 여부", "실제 근무지", "고용형태·전환", "보수"]) {
      expect(html).toContain(title);
    }
    expect(html).toContain("내 공고 입력");
    expect(html).toMatch(/<a [^>]*href="\/"[^>]*aria-label="공고대로 홈"/);
    expect(html).toContain("공고 한눈에");
    expect(html).toContain("연습용 공고 선택");
  });

  it("판정 기능을 연결하기 전의 안내는 남아 있지 않다", () => {
    const html = renderToStaticMarkup(<PostingWorkspace />);

    expect(html).not.toContain("입력 내용 확인");
    expect(html).not.toContain("판정 기능을 연결한 뒤");
  });
});
