import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { exampleCompany } from "../src/lib/company/fixtures";

const SCRIPT = join(process.cwd(), "scripts", "check-data.mts");

const madeDirs: string[] = [];

/** 회사 파일 몇 개가 든 임시 폴더를 만든다. 값이 글자면 그대로, 아니면 JSON으로 적는다. */
function folderWith(files: Record<string, unknown>): string {
  const dir = mkdtempSync(join(tmpdir(), "gonggo-check-"));
  madeDirs.push(dir);
  for (const [name, content] of Object.entries(files)) {
    const text = typeof content === "string" ? content : JSON.stringify(content, null, 2);
    writeFileSync(join(dir, name), text);
  }
  return dir;
}

/** data/companies 폴더에 회사 파일 몇 개가 든 임시 프로젝트를 만들고, 그 맨 위 폴더를 돌려준다. */
function projectWith(files: Record<string, unknown>): string {
  const root = folderWith({});
  const dir = join(root, "data", "companies");
  mkdirSync(dir, { recursive: true });
  for (const [name, content] of Object.entries(files)) {
    writeFileSync(join(dir, name), JSON.stringify(content, null, 2));
  }
  return root;
}

/** 점검 명령을 실제로 돌린다. */
function check(args: string[], cwd = process.cwd()) {
  const result = spawnSync(process.execPath, [SCRIPT, ...args], {
    cwd,
    encoding: "utf8",
  });
  return { status: result.status, stdout: result.stdout };
}

function exampleWithFact(change: Record<string, unknown>) {
  const company = exampleCompany();
  return { ...company, facts: [{ ...company.facts[0], ...change }] };
}

afterEach(() => {
  for (const dir of madeDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("회사 파일 점검 명령 (npm run check:data)", () => {
  it("올바른 파일만 있으면 정상 종료하고 그 파일을 보여 준다", () => {
    const dir = folderWith({ "example-co.json": exampleCompany() });

    const result = check([dir]);

    expect(result.stdout).toContain("example-co.json");
    expect(result.status).toBe(0);
  });

  it("틀린 파일이 있으면 파일 이름과 틀린 위치를 알려 주고 실패로 종료한다", () => {
    const dir = folderWith({
      "example-co.json": exampleWithFact({ asOf: "2026/09/30" }),
    });

    const result = check([dir]);

    expect(result.stdout).toContain("example-co.json");
    expect(result.stdout).toContain("facts[0].asOf");
    expect(result.status).toBe(1);
  });

  it("파일 이름이 id와 다르면 그 파일을 짚고 실패로 종료한다", () => {
    const dir = folderWith({ "other-name.json": exampleCompany() });

    const result = check([dir]);

    expect(result.stdout).toContain("other-name.json");
    expect(result.stdout).toContain("example-co");
    expect(result.status).toBe(1);
  });

  it("JSON 문법이 틀린 파일이 있으면 그 파일을 짚고 실패로 종료한다", () => {
    const dir = folderWith({ "broken-co.json": '{ "id": "broken-co", ' });

    const result = check([dir]);

    expect(result.stdout).toContain("broken-co.json");
    expect(result.status).toBe(1);
  });

  it("경고만 있으면 경고 위치를 보여 주되 정상 종료한다", () => {
    const dir = folderWith({
      "example-co.json": exampleWithFact({ checkedBy: "", checkedOn: "" }),
    });

    const result = check([dir]);

    expect(result.stdout).toContain("facts[0].checkedBy");
    expect(result.status).toBe(0);
  });

  it("화면에 나가는 값과 확인 전인 값이 각각 몇 개인지 알려 준다", () => {
    const company = exampleCompany();
    const checked = company.facts[0];
    const unchecked = { ...checked, key: "founded_on", checkedBy: "", checkedOn: "" };
    const dir = folderWith({
      "example-co.json": { ...company, facts: [checked, checked, unchecked] },
    });

    const result = check([dir]);

    expect(result.stdout).toMatch(/화면에 나가는 값 2개/);
    expect(result.stdout).toMatch(/확인 전 1개/);
  });

  it(".json이 아닌 파일은 회사 파일로 보지 않는다", () => {
    const dir = folderWith({
      "example-co.json": exampleCompany(),
      "README.md": "# 회사 파일 넣는 곳",
    });

    const result = check([dir]);

    expect(result.stdout).not.toContain("README.md");
    expect(result.status).toBe(0);
  });

  it("폴더가 없으면 회사 파일이 아직 없다고 보고 정상 종료한다", () => {
    const dir = join(folderWith({}), "없는-폴더");

    const result = check([dir]);

    expect(result.stdout).toContain("없는-폴더");
    expect(result.status).toBe(0);
  });

  it("파일 이름이 id와 다른 파일의 사실은 화면에 나가는 값으로 세지 않는다", () => {
    const dir = folderWith({ "other-name.json": exampleCompany() });

    const result = check([dir]);

    expect(result.stdout).toMatch(/화면에 나가는 값 0개/);
  });

  it("폴더를 적지 않으면 지금 위치의 data/companies를 점검한다", () => {
    const root = projectWith({
      "example-co.json": exampleWithFact({ level: "공식" }),
    });

    const result = check([], root);

    expect(result.stdout).toContain("facts[0].level");
    expect(result.status).toBe(1);
  });
});

describe("정식 자료 폴더(data/companies) 점검", () => {
  it("확인자가 없는 사실이 있으면 그 자리를 짚고 실패로 종료한다", () => {
    const root = projectWith({
      "example-co.json": exampleWithFact({ checkedBy: "", checkedOn: "" }),
    });

    const result = check([], root);

    expect(result.stdout).toContain("facts[0].checkedBy");
    expect(result.status).toBe(1);
  });

  it("폴더를 data/companies라고 직접 적어도 똑같이 실패로 종료한다", () => {
    const root = projectWith({
      "example-co.json": exampleWithFact({ checkedBy: "", checkedOn: "" }),
    });

    const result = check([join("data", "companies")], root);

    expect(result.stdout).toContain("facts[0].checkedBy");
    expect(result.status).toBe(1);
  });

  it("확인자가 모두 있는 파일만 있으면 정상 종료한다", () => {
    const root = projectWith({ "example-co.json": exampleCompany() });

    const result = check([], root);

    expect(result.stdout).toContain("example-co.json");
    expect(result.status).toBe(0);
  });
});

describe("저장소에 실제로 든 회사 파일", () => {
  it("data/companies의 모든 파일이 점검을 통과한다", () => {
    const result = check([]);

    expect(result.status, result.stdout).toBe(0);
  });
});
