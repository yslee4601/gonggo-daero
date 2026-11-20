import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { exampleCompany } from "./fixtures";
import { COMPANIES, loadCompanies, REJECTED_FILES } from "./registry";

// fixtures의 예시 회사는 지어낸 것이다. 실제 회사 사실이 아니다.

/** data/companies에 있는 회사 파일 이름 (.json 뺀 것). 폴더가 없으면 빈 목록. */
function companyFileIds(): string[] {
  const dir = join(process.cwd(), "data", "companies");
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.endsWith(".json"))
    .map((name) => name.slice(0, -".json".length))
    .sort();
}

describe("앱에 싣는 회사 목록", () => {
  it("data/companies의 파일마다 하나씩 등록되어 있다 (파일을 더하면 registry.ts에도 더한다)", () => {
    expect(COMPANIES.map((company) => company.id).sort()).toEqual(companyFileIds());
  });

  it("등록한 파일 가운데 검사에서 빠진 것이 없다", () => {
    expect(REJECTED_FILES).toBe(0);
  });
});

describe("회사 파일 읽기", () => {
  it("모든 사실을 사람이 확인한 파일은 싣는다", () => {
    const { companies, rejected } = loadCompanies([exampleCompany()]);

    expect(companies.map((company) => company.id)).toEqual(["example-co"]);
    expect(rejected).toBe(0);
  });

  it("확인자가 비어 있는 사실이 하나라도 있으면 그 파일은 싣지 않는다", () => {
    const unchecked = exampleCompany();
    unchecked.facts[0].checkedBy = "";
    unchecked.facts[0].checkedOn = "";
    const checked = { ...exampleCompany(), id: "checked-co" };

    const { companies, rejected } = loadCompanies([unchecked, checked]);

    expect(companies.map((company) => company.id)).toEqual(["checked-co"]);
    expect(rejected).toBe(1);
  });

  it("틀이 틀린 파일은 싣지 않는다", () => {
    expect(loadCompanies([{ id: "broken" }, null])).toEqual({ companies: [], rejected: 2 });
  });
});
