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
  expect(first.fields.급여정보).toBe("회사 내규");
  expect(body).toContain("급여정보\n회사 내규\n응시자격");
  expect(body).not.toMatch(/가상담당값|가상문의값|제외할 우대 경력/);

  vi.setSystemTime(new Date("2026-11-23T15:01:00Z"));
  await collect(2, "101", "102");
  expect(fetch).toHaveBeenCalledTimes(2);
  const [same, second] = indexRows();
  expect(same).toEqual(first);
  expect(second).toMatchObject({ n: "02", idx: "102", collectedOn: "2026-11-24" });
});

it.each(["202", "203"])("인덱스 교체 실패 후 %s로 이어 받으면 본문과 인덱스가 일치한다", async (retry) => {
  await collect(1, "201");
  const first = indexRows();
  fs.renameSync.mockImplementationOnce(() => { throw new Error("검사용 교체 실패"); });
  await expect(collect(2, "202")).rejects.toThrow("검사용 교체 실패");
  expect(indexRows()).toEqual(first);
  expect(fs.readdirSync(output).sort()).toEqual(["01-201.txt", "index.json"]);
  await collect(2, "201", retry);
  expect(indexRows().map((row) => row.idx)).toEqual(["201", retry]);
  expect(fs.readdirSync(output).sort()).toEqual(["01-201.txt", `02-${retry}.txt`, "index.json"]);
});

it("표시 문자는 보존하고 연락처는 인덱스·본문·진행 로그에서 뺀다", async () => {
  const page = html.replace("평가용 모집", "지원 &middot; 기획 &amp; 운영")
    .replace("서울</td>", "서울&#xB7;경기<br>050700000000<br>담당자: q1@example.invalid<br>01000000000</td>")
    .replace("회사 내규", "회사 내규<br>급여 123456789원")
    .replace("관련 <strong>", "010-0000-0000<br>관련 <strong>");
  fetch.mockResolvedValue(new Response(page));
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  try {
    await collect(1, "301");
    const [row] = indexRows();
    const body = fs.readFileSync(join(output, "01-301.txt"), "utf8");
    expect(row.title).toBe("지원 · 기획 & 운영");
    expect(row.fields).toMatchObject({ 근무지: "서울·경기", 급여정보: "회사 내규 급여 123456789원" });
    expect(body).toContain("지원 · 기획 & 운영");
    expect(body).toContain("서울·경기");
    expect(body).toContain("급여 123456789원");
    expect(body + JSON.stringify(row) + JSON.stringify(log.mock.calls)).not.toMatch(/050700000000|010-?0000-?0000|example\.invalid|가상담당값/);
    expect(row.removedLines).toBeGreaterThan(0);
  } finally {
    log.mockRestore();
  }
});

it("번호가 여러 줄에 걸쳐 있어도 같은 칸과 응시자격에서 번호만 뺀다", async () => {
  const page = html.replace("서울</td>", "서울<br>010<br>0000<br>0000<br>경기</td>")
    .replace("관련 <strong>", "02<br>0000<br>0000<br>관련 <strong>");
  fetch.mockResolvedValue(new Response(page));
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  try {
    await collect(1, "303");
    const row = indexRows()[0];
    const body = fs.readFileSync(join(output, "01-303.txt"), "utf8");
    expect(row.fields.근무지).toBe("서울 경기");
    expect(body).toContain("관련 경력 2년 이상");
    expect(body + JSON.stringify(row) + JSON.stringify(log.mock.calls)).not.toContain("0000");
  } finally {
    log.mockRestore();
  }
});

it("메뉴 ‘문의’와 직무명 ‘담당자’가 있어도 안전한 기관과 제목은 저장한다", async () => {
  const page = "<nav><p>문의</p></nav>" + html.replace("평가용 모집", "시설관리 담당자(기간제) 채용");
  fetch.mockResolvedValue(new Response(page));
  await collect(1, "302");
  expect(indexRows()[0]).toMatchObject({ org: "평가용 가상 기관", title: "시설관리 담당자(기간제) 채용" });
});

it.each([
  ["평가용 가상 기관", "q1@example.invalid"], ["평가용 모집", "q1@example.invalid"],
  ["평가용 가상 기관", "담당자 가나다"], ["평가용 모집", "담당자 가나다"],
])("기관명·제목에 연락처가 있으면 원문을 저장하지 않는다 (%s, %s)", async (field, contact) => {
  fetch.mockResolvedValue(new Response(html.replace(field, field + " " + contact)));
  await collect(1, "401");
  expect(fs.readdirSync(output)).toEqual([]);
});

it("기존 본문은 인덱스 교체 실패의 정리 대상으로 삼지 않는다", async () => {
  fs.mkdirSync(output, { recursive: true });
  const path = join(output, "01-501.txt");
  fs.writeFileSync(path, "기존 기록");
  await expect(collect(1, "501")).rejects.toMatchObject({ code: "EEXIST" });
  expect(fs.readFileSync(path, "utf8")).toBe("기존 기록");
  expect(fs.readdirSync(output)).toEqual(["01-501.txt"]);
});
