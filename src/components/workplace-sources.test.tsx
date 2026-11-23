// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WorkplaceSources } from "./workplace-sources";
import type { Evidence } from "@/types";

const address = "서울 강남구 삼성로 634";
const evidence: Evidence[] = [{ kind: "posting", text: address, sourceName: "공고", asOf: "2026-11-23" }];
let root: Root;
let host: HTMLElement;
const request = vi.fn<typeof fetch>();
function source(name: string) {
  return Response.json({ name, dart: "found", factoriesAvailable: true, sources: [
    { label: "DART 본점", address, url: "https://dart.fss.or.kr/", date: "2026-11-23", dateLabel: "조회일" },
  ] });
}
async function render(posting: string) {
  await act(async () => root.render(<WorkplaceSources posting={posting} evidence={evidence} />));
}
describe("공식 주소 자동 조회", () => {
  beforeEach(() => {
    request.mockReset();
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("fetch", request);
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); });
  it("한 법인만 보이면 클릭 없이 조회하고 회사와 출처를 표시한다", async () => {
    request.mockResolvedValueOnce(source("알피바이오"));
    await render("㈜알피바이오 직원 채용");
    expect(request).toHaveBeenCalledTimes(1);
    expect(decodeURIComponent(String(request.mock.calls[0][0]))).toBe("/api/workplace-sources?name=알피바이오");
    expect(host.textContent).toContain("도로명·건물번호 일치");
    expect(host.querySelector("a")?.textContent).toBe("DART 본점");
  });
  it.each(["서울 근무", "파견 근무 · 고객사 ㈜알피바이오", "㈜회사하나 및 ㈜회사둘"])(
    "채용 주체가 모호하면 먼저 사용자가 고른다 (%s)", async (posting) => {
      await render(posting);
      expect(request).not.toHaveBeenCalled();
      expect(host.querySelector("input")).not.toBeNull();
    });
  it("삼성동만 명시한 공동채용 공고에서 두 회사의 공식 주소를 각각 조회한다", async () => {
    const posting = "신영·신영에셋\n신입/경력사원 공개채용\n회사\t모집 부문\t구분\n신영\t개발\t신입\n\t자금\t신입\n신영 에셋\t물류\t경력\n근무지\n서울시 강남구 삼성동\n채용 문의: 문의용 메일 jobs@example.com";
    request.mockImplementation(async (input) => {
      const params = new URL(String(input), "http://localhost").searchParams;
      expect(params.get("domains")).toBe("example.com");
      expect(String(input)).not.toContain("jobs");
      const name = params.get("name");
      return Response.json({ name, dart: "found", factoriesAvailable: true, sources: [{
        label: "DART 본점", address: "서울특별시 강남구 영동대로 517" + (name === "신영" ? " (삼성동, 아셈타워)" : ""),
        url: "https://dart.fss.or.kr/", date: "2026-11-23", dateLabel: "조회일",
      }] });
    });
    await act(async () => root.render(<WorkplaceSources posting={posting} evidence={[]} />));
    expect(request).toHaveBeenCalledTimes(2);
    const sections = host.querySelectorAll(".workplace-lookup");
    expect(sections[0].textContent).toContain("신영");
    expect(sections[0].textContent).toContain("삼성동까지 일치");
    expect(sections[1].textContent).toContain("신영에셋");
    expect(sections[1].textContent).toContain("공식 주소에 동·읍·면 표기 없음");
  });
  it("공백이 있는 법인명의 첫 단어만 자동 조회하지 않는다", async () => {
    await render("주식회사 한국 에너지");
    expect(request).not.toHaveBeenCalled();
    expect(host.querySelector("input")).not.toBeNull();
  });
  it("법인 자료가 없으면 주소가 다르다고 해석하지 않고 회사명 확인을 안내한다", async () => {
    request.mockResolvedValueOnce(Response.json({ name: "알피바이오", dart: "none", factoriesAvailable: true, sources: [] }));
    await render("회사명: ㈜알피바이오 (코스닥 상장)");
    expect(host.textContent).toContain("이 회사명으로 대조할 주소를 찾지 못했어요");
    expect(host.textContent).not.toContain("같은 건물 주소를 확인하지 못했어요");
  });
  it.each([["unavailable", true], ["none", false], ["unavailable", false]])(
    "조회 장애로 받은 주소가 없으면 비교를 보류하고 재시도할 수 있다 (%s, %s)", async (dart, factoriesAvailable) => {
      request.mockResolvedValueOnce(Response.json({ name: "알피바이오", dart, factoriesAvailable, sources: [] }));
      await render("회사명: 알피바이오");
      expect(host.querySelector("ul")).toBeNull();
      expect(host.textContent).toContain("주소가 없어 대조하지 못했어요");
      expect(host.textContent).toContain("다시 조회");
    });
  it("회사명 칸에 적힌 공백은 그대로 조회한다", async () => {
    request.mockResolvedValueOnce(source("한국 에너지"));
    await render("법인명: 주식회사 한국 에너지");
    expect(decodeURIComponent(String(request.mock.calls[0][0]))).toBe("/api/workplace-sources?name=한국 에너지");
  });
  it("회사명을 변경하는 동안 이전 조회가 끝나도 예전 회사 주소를 표시하지 않는다", async () => {
    let resolveFirst!: (r: Response) => void;
    request.mockReturnValueOnce(new Promise((resolve) => { resolveFirst = resolve; }));
    await render("㈜알피바이오");
    await act(async () => host.querySelector("button")!.click());
    expect((request.mock.calls[0][1]?.signal as AbortSignal).aborted).toBe(true);
    await act(async () => resolveFirst(source("알피바이오")));
    expect(host.textContent).not.toContain("도로명·건물번호 일치");
  });
});
