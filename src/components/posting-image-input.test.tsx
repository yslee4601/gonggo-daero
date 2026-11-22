// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PostingWorkspace } from "./posting-workspace";

class FakeWorker {
  static last: FakeWorker;
  onmessage?: (event: { data: { type: string; text?: string; review?: string } }) => void;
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
  async function paste(target: HTMLTextAreaElement, image?: File | File[], plain = "") {
    const event = new Event("paste", { bubbles: true, cancelable: true });
    const items = [];
    if (plain || !image) items.push({ kind: "string", type: "text/plain" });
    for (const file of image ? (Array.isArray(image) ? image : [image]) : []) {
      items.push({ kind: "file", type: file.type, getAsFile: () => file });
    }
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
  async function imageLoaded(index = 0) {
    await act(() => { host.querySelectorAll("dialog img")[index].dispatchEvent(new Event("load")); });
    return FakeWorker.last;
  }
  beforeEach(async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("Worker", FakeWorker);
    vi.spyOn(HTMLImageElement.prototype, "complete", "get").mockReturnValue(false);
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

  it("두 판독에서 숫자가 다르면 해당 장에 원본 대조를 안내하고 고친 숫자만 반영한다", async () => {
    const field = host.querySelector<HTMLTextAreaElement>("#posting")!;
    await paste(field, png);
    const worker = await imageLoaded();
    await act(() => worker.onmessage?.({ data: { type: "done", text: "급여 30%", review: "numbers" } }));
    await act(() => named("기준 공고 이미지 확인").click());
    expect(host.querySelector('dialog [role="status"]')?.textContent).toContain("숫자가 다르게");
    expect(field.value).toBe("");
    await input(host.querySelector("dialog textarea")!, "급여 90%");
    await act(() => button("기준 공고에 추가").click());
    expect(field.value).toBe("급여 90%");
  });

  it("이미지를 첨부해도 자동 전송하지 않고, 원본에서 감지한 개인정보는 글을 고쳐도 전송을 막는다", async () => {
    const send = vi.fn();
    vi.stubGlobal("fetch", send);
    await act(() => root.render(<PostingWorkspace clovaEnabled />));
    await paste(host.querySelector<HTMLTextAreaElement>("#posting")!, png);
    const worker = await imageLoaded();
    await act(() => worker.onmessage?.({ data: { type: "done", text: "연락처 sample@example.com" } }));
    await act(() => named("기준 공고 이미지 확인").click());
    const read = button("개인정보 없는 이미지로 클로바 판독");
    expect(read.disabled).toBe(true);
    await input(host.querySelector("dialog textarea")!, "일부만 옮긴 글");
    expect(read.disabled).toBe(true);
    expect(send).not.toHaveBeenCalled();
  });

  it("확대 판독이 실패해도 첫 판독 결과를 원본과 대조할 수 있다", async () => {
    await paste(host.querySelector<HTMLTextAreaElement>("#posting")!, png);
    const worker = await imageLoaded();
    await act(() => worker.onmessage?.({ data: { type: "first-pass", text: "계약직 6개월" } }));
    await act(() => worker.onmessage?.({ data: { type: "error" } }));
    await act(() => named("기준 공고 이미지 확인").click());
    expect(host.querySelector<HTMLTextAreaElement>("dialog textarea")?.value).toBe("계약직 6개월");
    expect(host.querySelector('dialog [role="status"]')?.textContent).toContain("한 번 읽은 글");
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

  it("입력 방식 선택 없이 한 화면에서 조건을 고르고 비교 공고를 추가할 수 있다", async () => {
    expect(host.textContent).not.toMatch(/입력 방식|나란히 비교|단계별 안내/);
    expect(host.querySelector("#posting")).toBeTruthy();
    expect(host.querySelectorAll('input[name="condition"]')).toHaveLength(4);
    await act(() => button("다른 사이트의 같은 공고 추가").click());
    expect(host.querySelector<HTMLElement>("#optional-posting")?.hidden).toBe(false);
    expect(named("비교 공고 이미지 첨부")).toBeTruthy();
  });

  it("공고만 제출하면 조건 오류를 알리고 첫 번째 조건으로 포커스를 옮긴다", async () => {
    await input(host.querySelector<HTMLTextAreaElement>("#posting")!, "공고 내용");
    await act(() => button("판정 보기").click());
    await act(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
    expect(host.querySelector('#condition-error[role="alert"]')?.textContent).toContain("조건");
    expect(document.activeElement?.id).toBe("condition-entry");
  });

  it.each(["파일 선택", "붙여넣기"])("%s으로 여러 장을 받아 고친 글을 첨부 순서대로 한 번만 합친다", async (method) => {
    const field = host.querySelector<HTMLTextAreaElement>("#posting")!;
    const second = new File(["second"], "2.png", { type: "image/png" });
    const third = new File(["third"], "3.jpg", { type: "image/jpeg" });
    await input(field, "공고 제목");
    if (method === "파일 선택") {
      const picker = host.querySelector<HTMLInputElement>('input[type="file"]')!;
      expect(picker.multiple).toBe(true);
      Object.defineProperty(picker, "files", { configurable: true, value: [png, second] });
      await act(() => { picker.dispatchEvent(new Event("change", { bubbles: true })); });
    } else {
      await paste(field, [png, second]);
    }
    await paste(field, third);
    expect(host.querySelectorAll("[data-pending-scan]")).toHaveLength(3);
    await act(() => named("기준 공고 2장 이미지 확인").click());
    for (const [index, file] of [png, second, third].entries()) {
      const worker = await imageLoaded(index);
      expect(worker.postMessage).toHaveBeenCalledWith(file);
      expect(button("기준 공고에 3장 순서대로 추가").disabled).toBe(true);
      await act(() => worker.onmessage?.({ data: { type: "done", text: `공고 ${index + 1}` } }));
    }
    await input(host.querySelectorAll<HTMLTextAreaElement>("dialog textarea")[1], "고친 2장");
    await act(() => button("기준 공고에 3장 순서대로 추가").click());
    expect(field.value).toBe("공고 제목\n공고 1\n\n고친 2장\n\n공고 3");
    await paste(field, png);
    const extra = await imageLoaded(3);
    await act(() => extra.onmessage?.({ data: { type: "done", text: "마지막 장" } }));
    await act(() => named("기준 공고 4장 이미지 확인").click());
    await act(() => button("기준 공고에 추가").click());
    expect(field.value).toBe("공고 제목\n공고 1\n\n고친 2장\n\n공고 3\n마지막 장");
  });

  it("읽는 장을 제거하면 다음 장부터 이어서 처리하고 이전 결과를 버린다", async () => {
    const field = host.querySelector<HTMLTextAreaElement>("#posting")!;
    const second = new File(["second"], "2.png", { type: "image/png" });
    await paste(field, [png, second]);
    const firstWorker = await imageLoaded();
    await act(() => named("기준 공고 1장 첨부 이미지 제거").click());
    await act(() => firstWorker.onmessage?.({ data: { type: "done", text: "삭제된 글" } }));
    expect(firstWorker.terminate).toHaveBeenCalled();
    const secondWorker = await imageLoaded();
    expect(secondWorker.postMessage).toHaveBeenCalledWith(second);
    await act(() => secondWorker.onmessage?.({ data: { type: "done", text: "남은 글" } }));
    await act(() => named("기준 공고 이미지 확인").click());
    await act(() => button("기준 공고에 추가").click());
    expect(field.value).toBe("남은 글");
  });
});
