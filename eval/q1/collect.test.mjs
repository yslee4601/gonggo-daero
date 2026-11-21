import * as fs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("node:fs", async (original) => {
  const actual = await original();
  return { ...actual, renameSync: vi.fn(actual.renameSync) };
});

let temporaryDirectory;
let output;
const args = process.argv;
const html = `
  <p>평가용 가상 기관</p><p>평가용 모집</p>
  <p>공고 URL : <a href="#">https://example.invalid/job</a></p>
  <table><tr><th>표준직무(NCS)</th><td>사무</td><th>고용형태</th><td>정규직</td>
  <th>근무지</th><td>서울</td><th>급여정보</th><td>회사 내규</td></tr></table>
  <h4>응시자격</h4><p>담당자<br><span>：</span><br>가상담당값</p>
  <p><span>문의처</span><span>:</span><strong>가상문의값</strong></p>
  <p>관련 <strong>경력</strong> 2년 이상</p>
  <h4>우대사항</h4><p>제외할 우대 경력</p><h4>결격사유</h4>`;

async function collect(count, ...ids) {
  vi.resetModules();
  process.argv = [...args.slice(0, 2), String(count), ...ids];
  await import("./collect.mjs");
}

function indexRows() {
  return JSON.parse(fs.readFileSync(join(output, "index.json"), "utf8"));
}

beforeEach(() => {
  temporaryDirectory = fs.mkdtempSync(join(tmpdir(), "q1-collect-"));
  output = join(temporaryDirectory, "new", "postings");
  vi.stubEnv("Q1_OUT", output);
  vi.stubGlobal("fetch", vi.fn(async () => {
    expect(fs.existsSync(output)).toBe(true);
    return new Response(html);
  }));
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-22T15:01:00Z"));
});

afterEach(() => {
  process.argv = args;
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  fs.rmSync(temporaryDirectory, { recursive: true, force: true });
});

it("가상 공고에서 줄 경계·연락처·우대 표제를 처리하고 수집을 재개한다", async () => {
  await collect(2, "101", "101");
  expect(fetch).toHaveBeenCalledTimes(1);
  const [first] = indexRows();
  expect(first).toMatchObject({ n: "01", org: "평가용 가상 기관", title: "평가용 모집", collectedOn: "2026-11-23" });
  const body = fs.readFileSync(join(output, "01-101.txt"), "utf8");
  expect(body).toContain("관련 경력 2년 이상");
  expect(body).not.toMatch(/가상담당값|가상문의값|제외할 우대 경력/);

  vi.setSystemTime(new Date("2026-11-23T15:01:00Z"));
  await collect(2, "101", "102");
  expect(fetch).toHaveBeenCalledTimes(2);
  const [same, second] = indexRows();
  expect(same).toEqual(first);
  expect(second).toMatchObject({ n: "02", idx: "102", collectedOn: "2026-11-24" });
});

it("인덱스 교체가 실패해도 직전 기록을 읽어 이어 받는다", async () => {
  await collect(1, "201");
  const first = indexRows();
  fs.renameSync.mockImplementationOnce(() => { throw new Error("검사용 교체 실패"); });
  await expect(collect(2, "202")).rejects.toThrow("검사용 교체 실패");
  expect(indexRows()).toEqual(first);
  expect(fs.readdirSync(output).filter((name) => name.endsWith(".tmp"))).toEqual([]);
  await collect(2, "201", "202");
  expect(indexRows().map((row) => row.idx)).toEqual(["201", "202"]);
});
