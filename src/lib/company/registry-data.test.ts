import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { describeRegion, isSpecific, regionOfAddress } from "@/engine/region";
import { judgePosting } from "@/lib/judge-posting";
import { findCompanies } from "./find";
import { COMPANIES } from "./registry";

// 여기서 보는 것은 data/companies에 실린 실제 회사 자료다.
// 값을 새로 지어내 검사하지 않는다. 사람이 원문에서 확인해 넣은 값이 판정까지 흘러가는지만 본다.
// 공고 글은 모두 테스트용으로 지어낸 것이다.

const AS_OF = "2026-11-21";

function companyOf(id: string) {
  const company = COMPANIES.find((item) => item.id === id);
  if (!company) throw new Error(`회사 파일이 실려 있지 않습니다: ${id}`);
  return company;
}

function addressOf(id: string, key: string): string {
  const fact = companyOf(id).facts.find((item) => item.key === key);
  if (!fact) throw new Error(`${id}에 ${key} 값이 없습니다`);
  return fact.value;
}

/** AI가 근무지 문장 하나를 이렇게 답했다고 치고 판정한다. */
function judgeWorkplace(id: string, posting: string, text: string, sido: string, sigungu: string) {
  return judgePosting(
    { posting, condition: "location", facts: companyOf(id).facts, asOf: AS_OF },
    { ask: async () => ({ candidates: [{ source: "posting", where: "근무지", text, sido, sigungu, vague: "" }] }) },
  );
}

describe("실린 회사 자료 (사람이 원문에서 확인한 값)", () => {
  it("주소를 확인한 회사 여섯 곳이 실려 있다", () => {
    expect(COMPANIES.map((company) => company.id).sort()).toEqual([
      "fadu",
      "finemtec",
      "kiria",
      "knf",
      "kospo",
      "pha",
    ]);
  });

  it("주소와 한국남부발전 공시 초임을 공식 자료로 싣는다", () => {
    const keys = new Set(COMPANIES.flatMap((company) => company.facts.map((fact) => fact.key)));

    expect([...keys].sort()).toEqual(["hq_address", "new_hire_pay", "site_address"]);
    expect(COMPANIES.filter((company) => company.facts.some((fact) => fact.key === "new_hire_pay")).map((company) => company.id))
      .toEqual(["kospo"]);
  });

  it("실린 사실마다 공식 출처, 출처 주소, 기준일, 확인한 사람과 날이 있다", () => {
    const facts = COMPANIES.flatMap((company) => company.facts);

    expect(facts.length).toBeGreaterThan(0);
    for (const fact of facts) {
      expect(fact.level).toBe("official");
      expect(fact.sourceName).not.toBe("");
      expect(fact.sourceUrl).toMatch(/^https:\/\//);
      expect(fact.asOf).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(fact.checkedBy).not.toBe("");
      expect(fact.checkedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it("회사마다 본사 주소가 있다", () => {
    for (const company of COMPANIES) {
      expect(company.facts.filter((fact) => fact.key === "hq_address")).toHaveLength(1);
    }
  });

  it.each([
    ["fadu", "hq_address", "서울 강남구"],
    ["finemtec", "hq_address", "경기 안양시 만안구"],
    ["finemtec", "site_address", "경기 화성시 만세구"],
    ["pha", "hq_address", "대구 달서구"],
    ["kospo", "hq_address", "부산 남구"],
    ["knf", "hq_address", "대전 유성구"],
    ["kiria", "hq_address", "대구 북구"],
  ])("%s의 %s에서 시·군·구까지 읽을 수 있다 (%s)", (id, key, expected) => {
    const region = regionOfAddress(addressOf(id, key));

    expect(isSpecific(region)).toBe(true);
    expect(describeRegion(region)).toBe(expected);
  });
});

describe("실린 회사 자료가 판정까지 흘러가는지", () => {
  it("공고 글에 회사 이름이 있으면 그 회사를 찾는다", () => {
    const found = findCompanies("피에이치에이 채용공고 (테스트용으로 지어낸 글)", COMPANIES);

    expect(found.map((match) => match.company.id)).toEqual(["pha"]);
  });

  it("법인 형태를 붙여 적은 이름으로도 찾는다", () => {
    const found = findCompanies("한국남부발전(주) 채용공고 (테스트용으로 지어낸 글)", COMPANIES);

    expect(found.map((match) => match.company.id)).toEqual(["kospo"]);
  });

  it("공고의 근무지가 본사와 같은 시·군·구면, 실린 본사 주소를 근거로 ①을 낸다", async () => {
    const text = "근무지: 대구 달서구";

    const { verdict } = await judgeWorkplace("pha", `테스트용으로 지어낸 글\n${text}`, text, "대구", "달서구");

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.evidence).toContainEqual(
      expect.objectContaining({ kind: "official", text: addressOf("pha", "hq_address") }),
    );
  });

  it("'본사'와 주소를 한 줄에 적은 근무지가 실린 본사 주소와 같은 시·군·구면 ①이다", async () => {
    // 실제 공고에서 본 모양: '○○ 본사 서울특별시 강남구 …'
    const text = "근무지: 본사 서울특별시 강남구 테스트로 1";

    const { verdict } = await judgeWorkplace("fadu", `테스트용으로 지어낸 글\n${text}`, text, "서울특별시", "강남구");

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.evidence).toContainEqual(
      expect.objectContaining({ kind: "official", text: addressOf("fadu", "hq_address") }),
    );
  });

  it("공고의 근무지가 본사가 아닌 실린 사업장과 같으면 ①이고, 본사와 다른 사업장이라고 적는다", async () => {
    const text = "근무지: 경기 화성시 팔탄면";

    const { verdict } = await judgeWorkplace("finemtec", `테스트용으로 지어낸 글\n${text}`, text, "경기", "화성시");

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.reason).toContain("본사와 다른 사업장입니다");
  });

  it("공고의 근무지가 실린 주소 어디와도 다르면 ②가 아니라 ④다 (사업장 목록이 빠짐없다고 볼 수 없다)", async () => {
    const text = "근무지: 서울 강남구";

    const { verdict } = await judgeWorkplace("kospo", `테스트용으로 지어낸 글\n${text}`, text, "서울", "강남구");

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toContain("확인된 공식 사업장 주소에서 찾지 못했습니다");
  });
});

describe("출처 목록의 사실별 연결 (검토에서 찾음: 주소를 옮긴 뒤 번호가 어긋나 있었다)", () => {
  interface FactSource {
    file?: string;
    index: number;
    key: string;
  }
  const root = join(__dirname, "../../..");
  const readJson = (path: string) => JSON.parse(readFileSync(join(root, path), "utf8"));
  const sources: { companies: { id: string; file: string; factSources: FactSource[] }[] } = readJson(
    "docs/research/d1-sources.json",
  );

  it.each(sources.companies.map((company) => [company.id, company] as const))(
    "%s: 연결마다 가리키는 파일의 그 자리에 그 항목이 있다",
    (_id, company) => {
      for (const link of company.factSources) {
        const facts: { key: string }[] = readJson(link.file ?? company.file).facts;
        expect(facts[link.index]?.key, `${link.file ?? company.file}의 facts[${link.index}]`).toBe(link.key);
      }
    },
  );

  it.each(sources.companies.map((company) => [company.id, company] as const))(
    "%s: 수집안에 남은 사실마다 출처 연결이 하나씩 있다",
    (_id, company) => {
      const facts: { key: string }[] = readJson(company.file).facts;
      const linked = company.factSources.filter((link) => link.file === undefined).map((link) => link.index);
      expect([...linked].sort()).toEqual(facts.map((_fact, index) => index));
    },
  );
});
