// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PostingWorkspace } from "./posting-workspace";
import { readPostingImage } from "./read-posting-image";

vi.mock("./read-posting-image", () => ({ readPostingImage: vi.fn() }));

describe("클로바 공고 이미지 입력", () => {
  let root: Root;
  let host: HTMLElement;
  const requests: {
    url: string; signal: AbortSignal; done: (result: { text: string; needsReview: boolean }) => void; fail: (error: Error) => void;
  }[] = [];
  const png = new File(["test"], "공고.png", { type: "image/png" });

  function button(label: string) {
    const match = Array.from(host.querySelectorAll("button")).find((item) => item.textContent === label);
    if (!match) throw Error(label);
    return match;
  }
  function named(label: string) { return host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!; }
  function field(id = "posting") { return host.querySelector<HTMLTextAreaElement>("#" + id)!; }
  async function confirmSelection() {
    const confirm = host.querySelector<HTMLButtonElement>("dialog[open] .primary-button");
    if (confirm) await act(() => confirm.click());
  }
  async function paste(target: HTMLElement, images: File[], plain = "", confirm = true) {
    const event = new Event("paste", { bubbles: true, cancelable: true });
    const items = images.map((file) => ({ kind: "file", type: file.type, getAsFile: () => file }));
    Object.defineProperty(event, "clipboardData", { value: { items, getData: () => plain } });
    await act(() => { target.dispatchEvent(event); });
    if (confirm) await confirmSelection();
    return event;
  }
  async function input(target: HTMLTextAreaElement, value: string) {
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    await act(() => { setter.call(target, value); target.dispatchEvent(new Event("input", { bubbles: true })); });
  }
  async function done(index: number, text: string, needsReview = false) {
    await act(() => requests[index].done({ text, needsReview }));
  }
  beforeEach(async () => {
    requests.length = 0;
    let next = 0;
    vi.mocked(readPostingImage).mockImplementation((url, signal) => new Promise((resolve, reject) =>
      requests.push({ url, signal, done: resolve, fail: reject })));
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.spyOn(URL, "createObjectURL").mockImplementation(() => "blob:fixture-" + (++next));
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(() => root.render(<PostingWorkspace />));
    await act(() => button("내 공고 입력").click());
  });
  afterEach(async () => {
    await act(() => root.unmount());
    host.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it.each(["posting", "comparison-posting"])("%s에서는 첨부 즉시 읽고 그사이 편집한 본문 뒤에 결과를 한 번만 넣는다", async (id) => {
    if (id === "comparison-posting") await act(() => button("다른 사이트의 같은 공고 추가").click());
    await paste(field(id), [png]);
    expect(requests).toHaveLength(1);
    expect(host.querySelector("dialog")?.open).toBe(false);
    await input(field(id), "직접 작성");
    await done(0, "수습 급여 90%");
    expect(field(id).value).toBe("직접 작성\n\n수습 급여 90%");
    expect(host.textContent).not.toMatch(/네이버|클로바|기준 공고에 추가|비교 공고에 추가|기기에서 글/);
    expect(host.querySelector("[data-pending-scan]")).toBeNull();
    const label = id === "posting" ? "기준 공고" : "비교 공고";
    await act(() => named(label + " 이미지 확인").click());
    expect(host.querySelector("dialog pre")?.textContent).toBe("수습 급여 90%");
    await act(() => button("닫기").click());
    await act(() => named(label + " 첨부 이미지 제거").click());
    expect(field(id).value).toBe("직접 작성\n\n수습 급여 90%");
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:fixture-1");
    expect(requests).toHaveLength(1);
  });

  it.each(["파일 선택", "붙여넣기"])("%s한 여러 장과 이어 붙인 추가 이미지를 첨부 순서대로 자동 입력한다", async (method) => {
    if (method === "파일 선택") {
      const picker = host.querySelector<HTMLInputElement>('input[type="file"]')!;
      expect(picker.multiple).toBe(true);
      Object.defineProperty(picker, "files", { configurable: true, value: [png, png] });
      await act(() => { picker.dispatchEvent(new Event("change", { bubbles: true })); });
      await confirmSelection();
    } else { await paste(field(), [png, png]); }
    await paste(field(), [png]);
    for (const [index, text] of ["IT 운영", "경력 무관", "연봉 3,250만 원"].entries()) {
      expect(requests).toHaveLength(index + 1);
      expect(requests[index].url).toBe("blob:fixture-" + (index + 1));
      await done(index, text);
    }
    expect(field().value).toBe("IT 운영\n\n경력 무관\n\n연봉 3,250만 원");
    expect(host.querySelector("[data-pending-scan]")).toBeNull();
  });

  it("읽는 장을 제거하면 취소하고 늦게 온 글은 입력칸에 넣지 않는다", async () => {
    await paste(field(), [png, png]);
    await act(() => named("기준 공고 1장 첨부 이미지 제거").click());
    expect(requests[0].signal.aborted).toBe(true);
    await done(0, "삭제한 글");
    await done(1, "남은 장");
    expect(field().value).toBe("남은 장");
  });

  it("클로바가 실패하면 실패한 장을 표시하고 다음 장을 읽는다", async () => {
    await paste(field(), [png, png]);
    await act(() => requests[0].fail(new Error("지금은 이미지를 읽을 수 없어요. 공고 글을 직접 입력해 주세요.")));
    await done(1, "읽힌 공고", true);
    expect(field().value).toBe("읽힌 공고");
    expect(host.textContent).toContain("판독 실패");
    await act(() => button("판정 보기").click());
    await act(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
    expect(host.querySelector("dialog")?.open).toBe(true);
    expect(host.querySelector("dialog")?.textContent).toContain("지금은 이미지를 읽을 수 없어요. 공고 글을 직접 입력해 주세요.");
    await act(() => button("1장 · 이미지 제거").click());
    expect(host.querySelector("[data-pending-scan]")).toBeNull();
  });

  it("공고를 읽기 전에 판정을 누르면 진행 중인 장을 보여 주고, 완료한 뒤에는 확인을 강제하지 않는다", async () => {
    await paste(field(), [png]);
    await act(() => button("판정 보기").click());
    await act(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
    expect(host.querySelector("dialog")?.open).toBe(true);
    await done(0, "경력 무관");
    await act(() => button("닫기").click());
    await act(() => button("판정 보기").click());
    await act(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
    expect(host.querySelector("dialog")?.open).toBe(false);
    expect(document.activeElement?.id).toBe("condition-entry");
  });

  it("예시 결과를 보고 돌아와도 원본과 입력칸의 수정이 유지된다", async () => {
    await paste(field(), [png]);
    await done(0, "경력 8년");
    await input(field(), "경력 3년");
    await act(() => button("예시 결과 보기").click());
    await act(() => button("내 공고 입력").click());
    expect(field().value).toBe("경력 3년");
    expect(named("기준 공고 이미지 확인")).toBeTruthy();
    expect(requests).toHaveLength(1);
  });

  it("일반 글과 지원하지 않는 파일은 네이버에 보내지 않는다", async () => {
    expect((await paste(field(), [png], "기존 공고")).defaultPrevented).toBe(false);
    await paste(field(), [new File(["data"], "공고.gif", { type: "image/gif" })]);
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("PNG 또는 JPG");
    expect(requests).toHaveLength(0);
  });

  it("빈 칸에 주소만 붙이면 캡처를 안내하고, 이미지와 주소를 함께 복사하면 이미지를 판독한다", async () => {
    const url = "https://example.com/job/12";
    expect((await paste(field(), [], url)).defaultPrevented).toBe(true);
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("공고 주소만");
    await input(field(), "채용공고");
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect((await paste(field(), [], url)).defaultPrevented).toBe(false);
    expect(requests).toHaveLength(0);
    expect((await paste(field(), [png], url)).defaultPrevented).toBe(true);
    await done(0, "경력 3년 이상");
    expect(field().value).toBe("채용공고\n\n경력 3년 이상");
  });

  it("개인정보를 가렸는지 한 묶음에 한 번 묻고 취소한 이미지는 전송하지 않는다", async () => {
    await input(field(), "작성 중");
    await paste(field(), [png, png], "", false);
    expect(host.querySelector("dialog[open] h2")?.textContent).toContain("이미지 2장");
    expect(host.querySelector("dialog[open]")?.textContent).toContain("외부 서비스로 보내요");
    await act(() => button("취소").click());
    expect(requests).toHaveLength(0);
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(field().value).toBe("작성 중");
  });

  it("빠른 입력 화면에서 개인정보 가리기 안내를 제공한다", () => {
    expect(host.textContent).not.toMatch(/입력 방식|나란히 비교|단계별 안내/);
    expect(host.querySelector("#privacy-hint")?.textContent).toContain("이름·연락처를 가린 공고");
    expect(host.textContent).not.toMatch(/네이버|클로바|CLOVA/i);
    expect(host.querySelectorAll('input[name="condition"]')).toHaveLength(4);
  });

  it("이미지 입력이 꺼진 환경은 파일 선택이나 붙여넣기로 판독을 시작하지 않는다", async () => {
    await act(() => root.render(<PostingWorkspace imageInput={false} />));
    expect(host.querySelector('input[type="file"]')).toBeNull();
    expect(host.querySelector("#privacy-hint")?.textContent).not.toContain("클로바");
    expect((await paste(field(), [png])).defaultPrevented).toBe(false);
    expect(requests).toHaveLength(0);
    await input(field(), "직접 작성");
    expect(field().value).toBe("직접 작성");
  });
});
