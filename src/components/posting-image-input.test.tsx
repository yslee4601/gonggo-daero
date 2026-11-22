// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PostingWorkspace } from "./posting-workspace";

class FakeWorker {
  static last: FakeWorker;
  onmessage?: (event: { data: { type: string; text?: string } }) => void;
  postMessage = vi.fn();
  terminate = vi.fn();
  constructor() { FakeWorker.last = this; }
}

describe("공고 이미지 입력", () => {
  let root: Root;
  let host: HTMLElement;
  const png = new File(["sample"], "공고.png", { type: "image/png" });

  function button(label: string) {
    const match = Array.from(host.querySelectorAll("button")).find((item) => item.textContent === label);
    if (!match) throw Error(label);
    return match;
  }
  function named(label: string) {
    return host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
  }
  async function paste(target: HTMLTextAreaElement, image?: File, plain = "") {
    const event = new Event("paste", { bubbles: true, cancelable: true });
    const items = [];
    if (plain || !image) items.push({ kind: "string", type: "text/plain" });
    if (image) items.push({ kind: "file", type: image.type, getAsFile: () => image });
    Object.defineProperty(event, "clipboardData", { value: { items, getData: () => plain } });
    await act(() => { target.dispatchEvent(event); });
    return event;
  }
  async function input(field: HTMLTextAreaElement, value: string) {
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    await act(() => {
      setter.call(field, value);
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }
  async function imageLoaded() {
    await act(() => { host.querySelector("dialog img")!.dispatchEvent(new Event("load")); });
    return FakeWorker.last;
  }
  beforeEach(async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("Worker", FakeWorker);
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:scan");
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

  it.each(["posting", "comparison-posting"])("%s에는 확인한 글만 기존 입력 뒤에 추가한다", async (id) => {
    if (id === "comparison-posting") await act(() => button("다른 사이트의 같은 공고 추가").click());
    const field = host.querySelector<HTMLTextAreaElement>("#" + id)!;
    await input(field, "기존 원문");
    await paste(field, png);
    const label = id === "posting" ? "기준 공고" : "비교 공고";
    expect(host.querySelector("dialog")?.open).toBe(false);
    await act(() => named(label + " 이미지 확인").click());
    const worker = await imageLoaded();
    expect(worker.postMessage).toHaveBeenCalledWith(png);
    await act(() => worker.onmessage?.({ data: { type: "done", text: "경력 8년" } }));
    expect(field.value).toBe("기존 원문");
    await input(host.querySelector("dialog textarea")!, "경력 3년");
    await act(() => button(label + "에 추가").click());
    expect(field.value).toBe("기존 원문\n경력 3년");
    expect(host.querySelector("[data-pending-scan]")).toBeNull();
    await act(() => named(label + " 첨부 이미지 제거").click());
    expect(field.value).toBe("기존 원문\n경력 3년");
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:scan");
  });

  it("취소하면 인식 도중인 워커와 이미지를 정리하고 늦은 결과를 버린다", async () => {
    const field = host.querySelector<HTMLTextAreaElement>("#posting")!;
    await input(field, "기존 원문");
    await paste(field, png);
    const worker = await imageLoaded();
    await act(() => named("기준 공고 첨부 이미지 제거").click());
    await act(() => worker.onmessage?.({ data: { type: "done", text: "늦게 온 글" } }));
    expect(worker.terminate).toHaveBeenCalled();
    expect(host.querySelector("dialog")).toBeNull();
    expect(field.value).toBe("기존 원문");
  });

  it("일반 글 붙여넣기를 유지하고 지원하지 않는 이미지는 안내한다", async () => {
    const field = host.querySelector<HTMLTextAreaElement>("#posting")!;
    expect((await paste(field)).defaultPrevented).toBe(false);
    expect((await paste(field, png, "표에서 복사한 원문")).defaultPrevented).toBe(false);
    expect(host.querySelector("dialog")).toBeNull();
    await paste(field, new File(["test"], "공고.gif", { type: "image/gif" }));
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("PNG 또는 JPG");
    expect(host.querySelector("dialog")).toBeNull();
  });

  it("예시 결과를 보고 돌아와도 첨부 썸네일과 확인 중인 수정 내용을 유지한다", async () => {
    const field = host.querySelector<HTMLTextAreaElement>("#posting")!;
    await paste(field, png);
    const worker = await imageLoaded();
    await act(() => worker.onmessage?.({ data: { type: "done", text: "경력 8년" } }));
    await act(() => named("기준 공고 이미지 확인").click());
    await input(host.querySelector("dialog textarea")!, "경력 3년");
    await act(() => button("닫기").click());
    await act(() => button("예시 결과 보기").click());
    expect(host.querySelector("form")?.hidden).toBe(true);
    await act(() => button("내 공고 입력").click());
    await act(() => named("기준 공고 이미지 확인").click());
    expect(host.querySelector<HTMLTextAreaElement>("dialog textarea")?.value).toBe("경력 3년");
    await act(() => button("기준 공고에 추가").click());
    expect(field.value).toBe("경력 3년");
  });

  it("인식에 실패해도 원본을 보며 직접 고쳐 넣을 수 있다", async () => {
    const field = host.querySelector<HTMLTextAreaElement>("#posting")!;
    await paste(field, png);
    const worker = await imageLoaded();
    await act(() => worker.onmessage?.({ data: { type: "error" } }));
    await act(() => named("기준 공고 이미지 확인").click());
    expect(button("기준 공고에 추가").disabled).toBe(true);
    await input(host.querySelector("dialog textarea")!, "직접 확인한 글");
    await act(() => button("기준 공고에 추가").click());
    expect(field.value).toBe("직접 확인한 글");
  });

  it("이미지 확인 전에 판정을 누르면 원본 대조 창을 연다", async () => {
    const field = host.querySelector<HTMLTextAreaElement>("#posting")!;
    await paste(field, png);
    await act(() => button("판정 보기").click());
    await act(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
    expect(host.querySelector("dialog")?.open).toBe(true);
    expect(field.value).toBe("");
  });

  it("단계별 안내에서 조건을 보고 돌아오면 적용한 이미지와 글이 남는다", async () => {
    await act(() => host.querySelector<HTMLInputElement>('input[value="guided"]')!.click());
    const field = host.querySelector<HTMLTextAreaElement>("#posting")!;
    await paste(field, png);
    const worker = await imageLoaded();
    await act(() => worker.onmessage?.({ data: { type: "done", text: "정규직" } }));
    await act(() => named("기준 공고 이미지 확인").click());
    await act(() => button("기준 공고에 추가").click());
    await act(() => button("조건 선택으로").click());
    await act(() => button("이전 단계").click());
    expect(named("기준 공고 이미지 확인")).toBeTruthy();
    expect(host.querySelector<HTMLTextAreaElement>("#posting")?.value).toBe("정규직");
  });
});
