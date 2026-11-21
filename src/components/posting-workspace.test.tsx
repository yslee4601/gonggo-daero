import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PostingWorkspace } from "./posting-workspace";

describe("공고 입력 화면", () => {
  it("처음에는 공고 칸, 조건 네 가지, 판정 보기 단추가 보인다", () => {
    const html = renderToStaticMarkup(<PostingWorkspace />);

    expect(html).toContain("기준 공고");
    for (const title of ["신입 지원 여부", "실제 근무지", "고용형태·전환", "보수"]) {
      expect(html).toContain(title);
    }
    expect(html).toContain("판정 보기");
  });

  it("판정 기능을 연결하기 전의 안내는 남아 있지 않다", () => {
    const html = renderToStaticMarkup(<PostingWorkspace />);

    expect(html).not.toContain("입력 내용 확인");
    expect(html).not.toContain("판정 기능을 연결한 뒤");
  });
});
