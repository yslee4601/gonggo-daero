import { describe, expect, it } from "vitest";
import { exampleCompany as example } from "./fixtures";
import { checkCompany, showableFacts } from "./schema";

/** 예시 회사의 사실 한 줄에서 몇 칸만 바꾼 회사. */
function withFact(change: Record<string, unknown>) {
  const company = example();
  return { ...company, facts: [{ ...company.facts[0], ...change }] };
}

/** 예시 회사의 사실 한 줄에서 칸 하나를 뺀 회사. */
function withoutFactKey(key: string) {
  const company = example();
  const fact: Record<string, unknown> = { ...company.facts[0] };
  delete fact[key];
  return { ...company, facts: [fact] };
}

/** 오류가 난 위치만 모은다. 통과하면 빈 목록. */
function errorPaths(input: unknown): string[] {
  const result = checkCompany(input);
  return result.ok ? [] : result.errors.map((issue) => issue.path);
}

/** 경고가 붙은 위치만 모은다. */
function warningPaths(input: unknown): string[] {
  return checkCompany(input).warnings.map((issue) => issue.path);
}

describe("회사 사실 파일 검사", () => {
  it("기준 문서 7장의 예시 파일은 통과하고 경고도 없다", () => {
    expect(checkCompany(example())).toEqual({
      ok: true,
      company: example(),
      warnings: [],
    });
  });

  it.each([
    ["null", null],
    ["글자", "예시주식회사"],
    ["숫자", 42],
    ["목록", [example()]],
  ])("회사 파일이 객체가 아니면(%s) 오류다", (_name, input) => {
    const result = checkCompany(input);

    expect(result.ok).toBe(false);
  });

  it.each(["id", "name", "aliases", "lookalikes", "type", "fair", "facts"])(
    "꼭 있어야 하는 칸 %s가 빠지면 그 칸을 짚어 오류를 낸다",
    (key) => {
      const company: Record<string, unknown> = example();
      delete company[key];

      expect(errorPaths(company)).toEqual([key]);
    },
  );

  it("약속에 없는 칸(오타)은 그 칸을 짚어 오류를 낸다", () => {
    const company = { ...example(), alias: ["㈜예시"] };

    expect(errorPaths(company)).toEqual(["alias"]);
  });

  it.each([
    ["대문자와 빈칸", "Example Co"],
    ["한글", "예시"],
    ["밑줄", "example_co"],
    ["하이픈으로 시작", "-example"],
    ["하이픈 두 번", "example--co"],
    ["빈 글자", ""],
    ["글자가 아님", 7],
  ])("id가 영어 소문자·숫자·하이픈이 아니면(%s) 오류다", (_name, id) => {
    expect(errorPaths({ ...example(), id })).toEqual(["id"]);
  });

  it.each([
    ["빈 글자", ""],
    ["빈칸뿐", "   "],
    ["글자가 아님", 123],
  ])("회사 이름이 비어 있으면(%s) 오류다", (_name, name) => {
    expect(errorPaths({ ...example(), name })).toEqual(["name"]);
  });

  it("별칭이 목록이 아니면 오류다", () => {
    expect(errorPaths({ ...example(), aliases: "㈜예시" })).toEqual([
      "aliases",
    ]);
  });

  it("별칭 목록에 빈 글자가 있으면 몇 번째인지 짚어 오류를 낸다", () => {
    expect(errorPaths({ ...example(), aliases: ["㈜예시", ""] })).toEqual([
      "aliases[1]",
    ]);
  });

  it("별칭과 닮은 이름은 빈 목록이어도 통과한다", () => {
    const result = checkCompany({ ...example(), aliases: [], lookalikes: [] });

    expect(result.ok).toBe(true);
  });

  it("닮은 이름에 구분하는 법이 빠지면 그 자리를 짚어 오류를 낸다", () => {
    const company = { ...example(), lookalikes: [{ name: "예시텍" }] };

    expect(errorPaths(company)).toEqual(["lookalikes[0].howToTell"]);
  });

  it("닮은 이름 항목에 약속에 없는 칸이 있으면 오류다", () => {
    const company = {
      ...example(),
      lookalikes: [{ name: "예시텍", howToTell: "업종이 다름", city: "○○시" }],
    };

    expect(errorPaths(company)).toEqual(["lookalikes[0].city"]);
  });

  it("회사 종류가 상장·비상장·공공기관·외국이 아니면 오류다", () => {
    expect(errorPaths({ ...example(), type: "상장사" })).toEqual(["type"]);
  });

  it.each(["상장", "비상장", "공공기관", "외국"])(
    "회사 종류 %s는 통과한다",
    (type) => {
      expect(checkCompany({ ...example(), type }).ok).toBe(true);
    },
  );

  it("박람회 참가 칸이 true/false가 아니면 그 칸을 짚어 오류를 낸다", () => {
    const company = {
      ...example(),
      fair: { booth: "yes", interview: false, online: true },
    };

    expect(errorPaths(company)).toEqual(["fair.booth"]);
  });

  it("박람회 참가 칸 하나가 빠지면 그 칸을 짚어 오류를 낸다", () => {
    const company = { ...example(), fair: { booth: true, interview: false } };

    expect(errorPaths(company)).toEqual(["fair.online"]);
  });
});

describe("회사 사실 한 줄 검사", () => {
  it("facts가 목록이 아니면 오류다", () => {
    expect(errorPaths({ ...example(), facts: {} })).toEqual(["facts"]);
  });

  it("사실이 하나도 없는 회사도 통과한다", () => {
    expect(checkCompany({ ...example(), facts: [] }).ok).toBe(true);
  });

  it("사실이 객체가 아니면 몇 번째인지 짚어 오류를 낸다", () => {
    expect(errorPaths({ ...example(), facts: ["hq_address"] })).toEqual([
      "facts[0]",
    ]);
  });

  it.each(["key", "value", "level", "sourceName", "asOf", "checkedBy", "checkedOn"])(
    "사실에 꼭 있어야 하는 칸 %s가 빠지면 그 칸을 짚어 오류를 낸다",
    (key) => {
      expect(errorPaths(withoutFactKey(key))).toEqual([`facts[0].${key}`]);
    },
  );

  it("출처 주소(sourceUrl)는 없어도 오류가 아니다", () => {
    expect(checkCompany(withoutFactKey("sourceUrl")).ok).toBe(true);
  });

  it("사실에 약속에 없는 칸(오타)이 있으면 그 칸을 짚어 오류를 낸다", () => {
    const company = withFact({ sourceURL: "https://example.com/report" });

    expect(errorPaths(company)).toEqual(["facts[0].sourceURL"]);
  });

  it("두 번째 사실이 틀리면 facts[1]로 짚는다", () => {
    const company = example();
    const second = { ...company.facts[0], level: "공식" };

    expect(errorPaths({ ...company, facts: [company.facts[0], second] })).toEqual([
      "facts[1].level",
    ]);
  });

  it.each([
    ["key가 빈 글자", { key: "" }, "facts[0].key"],
    ["value가 빈 글자", { value: "" }, "facts[0].value"],
    ["value가 숫자", { value: 155 }, "facts[0].value"],
    ["sourceName이 빈칸뿐", { sourceName: "  " }, "facts[0].sourceName"],
  ])("사실의 %s이면 오류다", (_name, change, path) => {
    expect(errorPaths(withFact(change))).toEqual([path]);
  });

  it("level이 official·secondary가 아니면 오류다", () => {
    expect(errorPaths(withFact({ level: "공식" }))).toEqual(["facts[0].level"]);
  });

  it("level이 secondary인 사실도 통과한다", () => {
    expect(checkCompany(withFact({ level: "secondary" })).ok).toBe(true);
  });

  it.each([
    ["빗금으로 적음", "2026/09/30"],
    ["한 자리 달", "2026-9-30"],
    ["줄표 없음", "20260930"],
    ["없는 날짜 2월 30일", "2026-02-30"],
    ["없는 달 13월", "2026-13-01"],
    ["앞에 빈칸", " 2026-09-30"],
    ["빈 글자", ""],
    ["숫자", 20260930],
  ])("기준일(asOf)이 YYYY-MM-DD의 실제 날짜가 아니면(%s) 오류다", (_name, asOf) => {
    expect(errorPaths(withFact({ asOf }))).toEqual(["facts[0].asOf"]);
  });

  it("윤년의 2월 29일은 실제 날짜라서 통과한다", () => {
    expect(checkCompany(withFact({ asOf: "2024-02-29" })).ok).toBe(true);
  });

  it.each([
    ["http로 시작하지 않음", "www.example.com/report"],
    ["다른 방식의 주소", "ftp://example.com/report"],
    ["빈 글자", ""],
    ["숫자", 123],
  ])("출처 주소가 http(s) 주소가 아니면(%s) 오류다", (_name, sourceUrl) => {
    expect(errorPaths(withFact({ sourceUrl }))).toEqual(["facts[0].sourceUrl"]);
  });

  it.each([
    ["빈 글자", ""],
    ["없는 날짜", "2026-11-31"],
  ])("확인자가 있는데 확인한 날(checkedOn)이 %s이면 오류다", (_name, checkedOn) => {
    expect(errorPaths(withFact({ checkedBy: "예소", checkedOn }))).toEqual([
      "facts[0].checkedOn",
    ]);
  });

  it("아직 확인 전인 사실(확인자와 확인한 날이 빈 글자)은 오류가 아니다", () => {
    expect(checkCompany(withFact({ checkedBy: "", checkedOn: "" })).ok).toBe(true);
  });

  it("확인 전이어도 확인한 날에 날짜가 아닌 글자를 적으면 오류다", () => {
    expect(errorPaths(withFact({ checkedBy: "", checkedOn: "어제" }))).toEqual([
      "facts[0].checkedOn",
    ]);
  });

  it.each([
    ["checkedBy", { checkedBy: null }],
    ["checkedOn", { checkedOn: null }],
  ])("%s가 글자가 아니면 오류다", (key, change) => {
    expect(errorPaths(withFact(change))).toEqual([`facts[0].${key}`]);
  });

  it("틀린 곳이 여러 군데면 한 번에 모두 알려 준다", () => {
    const company = { ...withFact({ asOf: "2026/09/30" }), type: "상장사" };

    expect(errorPaths(company)).toEqual(["type", "facts[0].asOf"]);
  });
});

describe("회사 사실 파일 경고", () => {
  it("확인자가 비어 있는 사실은 화면에 안 나간다고 경고한다", () => {
    const company = withFact({ checkedBy: "", checkedOn: "" });

    expect(warningPaths(company)).toEqual(["facts[0].checkedBy"]);
  });

  it("자주 쓰는 key 목록에 없는 key는 오타일 수 있어 경고한다", () => {
    expect(warningPaths(withFact({ key: "hq_adress" }))).toEqual([
      "facts[0].key",
    ]);
  });

  it.each([
    "hq_address",
    "site_address",
    "founded_on",
    "listed_market",
    "new_hire_pay",
    "avg_pay",
    "employees",
  ])("자주 쓰는 key %s에는 경고가 없다", (key) => {
    expect(warningPaths(withFact({ key }))).toEqual([]);
  });

  it("출처 주소가 없는 사실은 주소를 적으라고 경고한다", () => {
    expect(warningPaths(withoutFactKey("sourceUrl"))).toEqual([
      "facts[0].sourceUrl",
    ]);
  });

  it("오류가 있는 파일에서도 경고를 함께 알려 준다", () => {
    const company = {
      ...withFact({ checkedBy: "", checkedOn: "" }),
      type: "상장사",
    };

    expect(errorPaths(company)).toEqual(["type"]);
    expect(warningPaths(company)).toEqual(["facts[0].checkedBy"]);
  });
});

describe("정식 자료로 검사할 때 (requireChecked)", () => {
  it("확인자가 비어 있는 사실은 경고가 아니라 오류다", () => {
    const company = withFact({ checkedBy: "", checkedOn: "" });

    const result = checkCompany(company, { requireChecked: true });

    expect(result.ok ? [] : result.errors.map((issue) => issue.path)).toEqual([
      "facts[0].checkedBy",
    ]);
    expect(result.warnings).toEqual([]);
  });

  it("확인자가 빈칸뿐인 사실도 오류다", () => {
    const company = withFact({ checkedBy: "   " });

    const result = checkCompany(company, { requireChecked: true });

    expect(result.ok ? [] : result.errors.map((issue) => issue.path)).toEqual([
      "facts[0].checkedBy",
    ]);
  });

  it("확인자가 모두 있는 파일은 그대로 통과한다", () => {
    expect(checkCompany(example(), { requireChecked: true })).toEqual({
      ok: true,
      company: example(),
      warnings: [],
    });
  });
});

describe("화면에 낼 사실 고르기", () => {
  it("확인자가 비어 있거나 빈칸뿐인 사실은 화면용 목록에서 빠진다", () => {
    const checked = { ...example().facts[0], value: "확인한 값" };
    const unchecked = { ...checked, value: "확인 전 값", checkedBy: "", checkedOn: "" };
    const blank = { ...checked, value: "확인자가 빈칸뿐인 값", checkedBy: "   " };
    const result = checkCompany({
      ...example(),
      facts: [unchecked, checked, blank],
    });
    if (!result.ok) throw new Error("이 회사 파일은 검사를 통과해야 한다");

    const values = showableFacts(result.company).map((fact) => fact.value);

    expect(values).toEqual(["확인한 값"]);
  });
});
