// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "@/lib/judge-api";
import * as ocr from "./read-posting-image";
import { PostingWorkspace } from "./posting-workspace";

const candidate = { id: "pha", name: "피에이치에이" };
const other = { id: "second", name: "다른 후보", detail: "대구 · 자동차부품" };
const sampleTitle = "피에이치에이 · 레이더 S/W개발";
let root: Root;
let host: HTMLDivElement;

function mockJudgement(input: api.JudgeDraft): Promise<api.JudgeOutcome> {
  return Promise.resolve({
    ok: true,
    verdict: {
      condition: input.condition, code: "NO_EVIDENCE", reason: "근무지 확인 필요",
      evidence: [], questions: [], aiWritten: [],
    },
    notes: {
      masked: { name: 0, phone: 0, email: 0 }, discarded: 0, aiFailed: false, tooLong: false,
      company: input.companyId
        ? { status: "matched", ...(input.companyId === candidate.id ? candidate : other), by: "chosen" }
        : { status: "candidates", candidates: [candidate, other] },
    },
  });
}

async function click(label: string) {
  const button = Array.from(host.querySelectorAll<HTMLElement>("button, summary"))
    .find((element) => element.textContent?.trim() === label);
  if (!button) throw new Error(`화면에 '${label}' 단추가 없습니다.`);
  await act(async () => { button.click(); });
}

async function selectSample(label: string) {
  await click("예시 공고");
  await click(label);
}

async function selectImage() {
  const picker = host.querySelector<HTMLInputElement>('input[type="file"]')!;
  Object.defineProperty(picker, "files", { configurable: true, value: [new File(["fixture"], "공고.png", { type: "image/png" })] });
  await act(() => { picker.dispatchEvent(new Event("change", { bubbles: true })); });
}

describe("입력 화면으로 돌아온 뒤 회사 선택", () => {
  beforeEach(async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.spyOn(api, "requestJudgement").mockImplementation(mockJudgement);
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(() => root.render(<PostingWorkspace />));
    await click("내 공고 입력");
    await selectSample(sampleTitle);
    await click("판정 보기");
    await click(candidate.name);
    expect(host.textContent).toContain("회사 다시 고르기");
  });

  afterEach(async () => {
    await act(() => root.unmount());
    host.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("입력에서 선택한 회사와 후보를 확인하고 다음 판정에 쓸 회사를 바꾼다", async () => {
    await click("입력 화면으로");
    const picker = host.querySelector<HTMLDetailsElement>(".draft-company")!;
    expect(picker.querySelector("summary")?.textContent).toContain(`선택한 회사 · ${candidate.name}`);
    const calls = vi.mocked(api.requestJudgement).mock.calls.length;
    await act(() => picker.querySelector("summary")!.click());
    await click(other.name + other.detail);
    expect(picker.querySelector("summary")?.textContent).toContain(other.name);
    expect(picker.open).toBe(false);
    expect(api.requestJudgement).toHaveBeenCalledTimes(calls);

    await click("판정 보기");
    expect(vi.mocked(api.requestJudgement).mock.lastCall![0].companyId).toBe(other.id);
    await click("입력 화면으로");
    expect(host.querySelector(".draft-company summary")?.textContent).toContain(other.name);
  });

  it("입력에서 선택을 풀고 회사 없이 판정할 수 있다", async () => {
    await click("입력 화면으로");
    await act(() => host.querySelector<HTMLElement>(".draft-company summary")!.click());
    await click("회사 선택 없이 진행");
    expect(host.querySelector(".draft-company summary")?.textContent).toContain("선택한 회사 · 없음");
    await click("판정 보기");
    expect(vi.mocked(api.requestJudgement).mock.lastCall![0].companyId).toBeUndefined();
  });

  it("같은 공고를 다시 제출할 때 선택한 회사로 판정한다", async () => {
    await click("입력 화면으로");
    await click("판정 보기");
    expect(api.requestJudgement).toHaveBeenLastCalledWith(expect.objectContaining({ companyId: candidate.id }));
    expect(host.textContent).toContain("회사 다시 고르기");
  });

  it("같은 예시를 다시 불러와도 회사 선택을 유지한다", async () => {
    await click("입력 화면으로");
    await selectSample(sampleTitle);
    expect(host.querySelector(".draft-company summary")?.textContent).toContain(candidate.name);
    await click("판정 보기");
    expect(vi.mocked(api.requestJudgement).mock.lastCall![0].companyId).toBe(candidate.id);
  });

  it("입력 화면에서 조건만 바꾸면 같은 회사로 새 조건을 판정한다", async () => {
    await click("입력 화면으로");
    const employment = host.querySelector<HTMLInputElement>("#condition-employment")!;
    await act(() => employment.click());
    expect(host.querySelector(".draft-company summary")?.textContent).toContain(candidate.name);
    await click("판정 보기");
    expect(api.requestJudgement).toHaveBeenLastCalledWith(expect.objectContaining({
      condition: "employment", companyId: candidate.id,
    }));
  });

  it.each(["posting", "comparison-posting"])("%s의 내용을 바꾸면 회사를 다시 확인한다", async (id) => {
    await click("입력 화면으로");
    if (id === "comparison-posting") await click("다른 사이트의 같은 공고 추가");
    const field = host.querySelector<HTMLTextAreaElement>(`#${id}`)!;
    // 브라우저에서 사용자가 입력하듯 DOM 값을 바꾼 뒤 input 이벤트를 보낸다.
    const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    await act(() => {
      setValue.call(field, "수정한 공고 본문");
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(host.querySelector(".draft-company")).toBeNull();
    await click("판정 보기");
    const input = vi.mocked(api.requestJudgement).mock.lastCall![0];
    expect(input[id === "posting" ? "posting" : "comparison"]).toBe("수정한 공고 본문");
    expect(input.companyId).toBeUndefined();
  });

  it("다른 예시를 불러오면 앞 공고의 회사를 보내지 않는다", async () => {
    await click("입력 화면으로");
    await selectSample("태준제약 · 임상팀");
    expect(host.querySelector(".draft-company")).toBeNull();
    await click("판정 보기");
    expect(vi.mocked(api.requestJudgement).mock.lastCall![0].companyId).toBeUndefined();
  });

  it("OCR로 본문에 글을 보태면 기존 글을 보존하고 회사는 다시 확인한다", async () => {
    vi.spyOn(ocr, "readPostingImage").mockResolvedValue({ text: "추가 모집 부문", needsReview: false });
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:posting-fixture");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    await click("입력 화면으로");
    const original = host.querySelector<HTMLTextAreaElement>("#posting")!.value;
    await selectImage();
    await click("개인정보 없는 이미지 첨부");
    expect(host.querySelector(".draft-company")).toBeNull();
    await click("판정 보기");
    const input = vi.mocked(api.requestJudgement).mock.lastCall![0];
    expect(input.posting).toBe(original + "\n\n추가 모집 부문");
    expect(input.companyId).toBeUndefined();
  });

  it.each(["개인정보", "원본"])("판정 중에 연 %s 확인창이 결과 화면을 막지 않는다", async (kind) => {
    await click("입력 화면으로");
    if (kind === "원본") {
      vi.spyOn(ocr, "readPostingImage").mockResolvedValue({ text: "추가 모집 부문", needsReview: false });
      vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:posting-fixture");
      vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
      await selectImage();
      await click("개인정보 없는 이미지 첨부");
    }
    const pending = Promise.withResolvers<api.JudgeOutcome>();
    vi.mocked(api.requestJudgement).mockReturnValueOnce(pending.promise);
    await click("판정 보기");
    if (kind === "개인정보") await selectImage();
    else await act(() => host.querySelector<HTMLButtonElement>('button[aria-label="기준 공고 이미지 확인"]')!.click());
    expect(host.querySelector("dialog[open]")).not.toBeNull();
    const outcome = await mockJudgement(vi.mocked(api.requestJudgement).mock.lastCall![0]);
    await act(async () => { pending.resolve(outcome); });
    expect(host.querySelector("#result-title")).not.toBeNull();
    expect(host.querySelector("dialog[open]")).toBeNull();
    await click("입력 화면으로");
    expect(host.querySelector<HTMLFormElement>("form.posting-form")!.hidden).toBe(false);
  });

  it("회사 다시 고르기로 선택을 풀면 재제출에서도 선택 전 상태를 유지한다", async () => {
    await click("회사 다시 고르기");
    await click("입력 화면으로");
    await click("판정 보기");
    expect(vi.mocked(api.requestJudgement).mock.lastCall![0].companyId).toBeUndefined();
    expect(host.textContent).toContain("어느 회사의 채용공고인가요?");
  });
});
