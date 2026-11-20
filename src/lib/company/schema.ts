import type { Company, CompanyFact, CompanyType, FactLevel } from "@/types";

/** 고칠 곳 하나. path는 파일 안의 위치다 (예: "facts[2].asOf"). */
export interface Issue {
  path: string;
  message: string;
}

export type CompanyCheck =
  | { ok: true; company: Company; warnings: Issue[] }
  | { ok: false; errors: Issue[]; warnings: Issue[] };

export interface CheckOptions {
  /**
   * 정식 자료(data/companies)를 볼 때 켠다.
   * 확인자가 비어 있는 사실을 경고가 아니라 오류로 본다.
   * 그 폴더에는 사람이 원문을 확인한 값만 들어가기 때문이다 (AGENTS.md 5번).
   */
  requireChecked?: boolean;
}

// 타입(src/types.ts)에 값이 늘거나 줄면 여기서 컴파일 오류가 나도록 Record로 둔다.
const COMPANY_TYPES: Record<CompanyType, true> = {
  상장: true,
  비상장: true,
  공공기관: true,
  외국: true,
};

const FACT_LEVELS: Record<FactLevel, true> = {
  official: true,
  secondary: true,
};

/** 기준 문서 7장의 '자주 쓰는 key'. 여기 없는 key도 쓸 수 있지만, 오타일 수 있어 경고한다. */
export const COMMON_FACT_KEYS: readonly string[] = [
  "hq_address",
  "site_address",
  "founded_on",
  "listed_market",
  "new_hire_pay",
  "avg_pay",
  "employees",
];

/** 파일 이름으로도 쓰이므로 영어 소문자·숫자·하이픈만 받는다. */
const ID_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const DATE_MESSAGE = "YYYY-MM-DD 형식의 실제 날짜여야 합니다. 예: 2026-09-30";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFilledString(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

/** YYYY-MM-DD로 적혔고 달력에 실제로 있는 날짜인지 본다. */
function isRealDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const date = new Date(`${value}T00:00:00Z`);
  // 2월 30일처럼 없는 날짜는 Date가 다음 달로 넘겨 버리므로 되돌려 적어 비교한다.
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function isHttpUrl(value: unknown): value is string {
  return (
    typeof value === "string" && /^https?:\/\//.test(value) && URL.canParse(value)
  );
}

function quoted(values: string[]): string {
  return values.map((value) => `"${value}"`).join(", ");
}

function at(parent: string, key: string): string {
  return parent === "" ? key : `${parent}.${key}`;
}

/**
 * 약속된 칸이 다 있는지, 약속에 없는 칸은 없는지 본다.
 * 있는 칸의 값은 여기서 보지 않는다.
 */
function checkKeys(
  record: Record<string, unknown>,
  required: readonly string[],
  parent: string,
  errors: Issue[],
  optional: readonly string[] = [],
): void {
  for (const key of required) {
    if (!Object.hasOwn(record, key)) {
      errors.push({ path: at(parent, key), message: "꼭 있어야 하는 칸입니다." });
    }
  }
  for (const key of Object.keys(record)) {
    if (!required.includes(key) && !optional.includes(key)) {
      errors.push({
        path: at(parent, key),
        message: "약속에 없는 칸입니다. 오타가 아닌지 확인하세요.",
      });
    }
  }
}

function checkFilledString(
  record: Record<string, unknown>,
  key: string,
  parent: string,
  errors: Issue[],
): void {
  if (Object.hasOwn(record, key) && !isFilledString(record[key])) {
    errors.push({ path: at(parent, key), message: "비어 있지 않은 글자여야 합니다." });
  }
}

function checkAliases(value: unknown, errors: Issue[]): void {
  if (!Array.isArray(value)) {
    errors.push({ path: "aliases", message: "목록([ ])이어야 합니다. 없으면 []로 둡니다." });
    return;
  }
  value.forEach((alias, index) => {
    if (!isFilledString(alias)) {
      errors.push({ path: `aliases[${index}]`, message: "비어 있지 않은 글자여야 합니다." });
    }
  });
}

function checkLookalikes(value: unknown, errors: Issue[]): void {
  if (!Array.isArray(value)) {
    errors.push({ path: "lookalikes", message: "목록([ ])이어야 합니다. 없으면 []로 둡니다." });
    return;
  }
  value.forEach((lookalike, index) => {
    const path = `lookalikes[${index}]`;
    if (!isRecord(lookalike)) {
      errors.push({ path, message: "{ name, howToTell } 모양의 객체여야 합니다." });
      return;
    }
    checkKeys(lookalike, ["name", "howToTell"], path, errors);
    checkFilledString(lookalike, "name", path, errors);
    checkFilledString(lookalike, "howToTell", path, errors);
  });
}

function checkFair(value: unknown, errors: Issue[]): void {
  if (!isRecord(value)) {
    errors.push({ path: "fair", message: "{ booth, interview, online } 모양의 객체여야 합니다." });
    return;
  }
  const keys = ["booth", "interview", "online"];
  checkKeys(value, keys, "fair", errors);
  for (const key of keys) {
    if (Object.hasOwn(value, key) && typeof value[key] !== "boolean") {
      errors.push({ path: at("fair", key), message: "true 또는 false여야 합니다." });
    }
  }
}

function checkFact(
  fact: unknown,
  index: number,
  errors: Issue[],
  warnings: Issue[],
  options: CheckOptions,
): void {
  const path = `facts[${index}]`;
  if (!isRecord(fact)) {
    errors.push({ path, message: "{ key, value, level, ... } 모양의 객체여야 합니다." });
    return;
  }
  checkKeys(
    fact,
    ["key", "value", "level", "sourceName", "asOf", "checkedBy", "checkedOn"],
    path,
    errors,
    ["sourceUrl"],
  );
  checkFilledString(fact, "key", path, errors);
  checkFilledString(fact, "value", path, errors);
  checkFilledString(fact, "sourceName", path, errors);

  if (
    Object.hasOwn(fact, "level") &&
    !(typeof fact.level === "string" && Object.hasOwn(FACT_LEVELS, fact.level))
  ) {
    errors.push({
      path: at(path, "level"),
      message: `${quoted(Object.keys(FACT_LEVELS))} 중 하나여야 합니다.`,
    });
  }
  if (Object.hasOwn(fact, "asOf") && !isRealDate(fact.asOf)) {
    errors.push({ path: at(path, "asOf"), message: DATE_MESSAGE });
  }
  if (Object.hasOwn(fact, "sourceUrl") && !isHttpUrl(fact.sourceUrl)) {
    errors.push({
      path: at(path, "sourceUrl"),
      message: "http:// 또는 https://로 시작하는 주소여야 합니다. 주소가 없으면 칸을 지웁니다.",
    });
  }

  if (Object.hasOwn(fact, "checkedBy") && typeof fact.checkedBy !== "string") {
    errors.push({
      path: at(path, "checkedBy"),
      message: '글자여야 합니다. 아직 확인 전이면 빈 글자 ""로 둡니다.',
    });
  }
  if (Object.hasOwn(fact, "checkedOn")) {
    const checkedOn = fact.checkedOn;
    if (typeof checkedOn !== "string") {
      errors.push({
        path: at(path, "checkedOn"),
        message: '글자여야 합니다. 아직 확인 전이면 빈 글자 ""로 둡니다.',
      });
    } else if (checkedOn === "") {
      if (isFilledString(fact.checkedBy)) {
        errors.push({
          path: at(path, "checkedOn"),
          message: "확인자를 적었으면 확인한 날도 적어야 합니다.",
        });
      }
    } else if (!isRealDate(checkedOn)) {
      errors.push({ path: at(path, "checkedOn"), message: DATE_MESSAGE });
    }
  }

  // 여기부터는 틀린 것은 아니지만 사람이 한 번 봐야 하는 것.
  if (isFilledString(fact.key) && !COMMON_FACT_KEYS.includes(fact.key)) {
    warnings.push({
      path: at(path, "key"),
      message: `자주 쓰는 key(${COMMON_FACT_KEYS.join(", ")})에 없습니다. 오타가 아닌지 확인하세요.`,
    });
  }
  if (!Object.hasOwn(fact, "sourceUrl")) {
    warnings.push({
      path: at(path, "sourceUrl"),
      message: "출처 주소가 없습니다. 주소가 있는 자료라면 sourceUrl에 적어 주세요.",
    });
  }
  if (typeof fact.checkedBy === "string" && !isFilledString(fact.checkedBy)) {
    if (options.requireChecked) {
      errors.push({
        path: at(path, "checkedBy"),
        message:
          "확인자가 비어 있습니다. 정식 자료에는 사람이 원문을 확인한 값만 둘 수 있습니다. 원문을 확인한 뒤 checkedBy와 checkedOn을 채워 주세요.",
      });
    } else {
      warnings.push({
        path: at(path, "checkedBy"),
        message:
          "확인자가 비어 있어 화면에 나가지 않습니다. 원문을 확인한 뒤 checkedBy와 checkedOn을 채워 주세요.",
      });
    }
  }
}

function checkFacts(
  value: unknown,
  errors: Issue[],
  warnings: Issue[],
  options: CheckOptions,
): void {
  if (!Array.isArray(value)) {
    errors.push({ path: "facts", message: "목록([ ])이어야 합니다. 없으면 []로 둡니다." });
    return;
  }
  value.forEach((fact, index) => checkFact(fact, index, errors, warnings, options));
}

/**
 * 화면에 내도 되는 사실인지 본다.
 * 확인자(checkedBy)가 비어 있는 값은 화면에 내지 않는다 (기준 문서 7장).
 */
export function isShowableFact(fact: CompanyFact): boolean {
  return isFilledString(fact.checkedBy);
}

/** 화면에 내도 되는 사실만 고른다. */
export function showableFacts(company: Company): CompanyFact[] {
  return company.facts.filter(isShowableFact);
}

/**
 * 회사 사실 파일 하나(JSON을 읽은 값)가 자료 약속(기준 문서 7장)에 맞는지 본다.
 *
 * - errors: 틀이 틀린 곳. 하나라도 있으면 ok가 false이고 company를 주지 않는다.
 * - warnings: 틀은 맞지만 사람이 한 번 봐야 하는 곳. ok와는 상관없이 함께 준다.
 *
 * 확인자가 비어 있는 사실은 보통 경고지만, requireChecked를 켜면 오류다.
 * 값이 사실인지는 보지 않는다. 그것은 사람이 원문에서 확인한다.
 */
export function checkCompany(
  input: unknown,
  options: CheckOptions = {},
): CompanyCheck {
  if (!isRecord(input)) {
    return {
      ok: false,
      errors: [{ path: "", message: "회사 파일은 { }로 감싼 객체여야 합니다." }],
      warnings: [],
    };
  }

  const errors: Issue[] = [];
  const warnings: Issue[] = [];
  checkKeys(
    input,
    ["id", "name", "aliases", "lookalikes", "type", "fair", "facts"],
    "",
    errors,
  );

  if (
    Object.hasOwn(input, "id") &&
    !(typeof input.id === "string" && ID_PATTERN.test(input.id))
  ) {
    errors.push({
      path: "id",
      message: '영어 소문자, 숫자, 하이픈(-)만 쓸 수 있습니다. 예: "example-co"',
    });
  }
  checkFilledString(input, "name", "", errors);
  if (Object.hasOwn(input, "aliases")) checkAliases(input.aliases, errors);
  if (Object.hasOwn(input, "lookalikes")) checkLookalikes(input.lookalikes, errors);
  if (
    Object.hasOwn(input, "type") &&
    !(typeof input.type === "string" && Object.hasOwn(COMPANY_TYPES, input.type))
  ) {
    errors.push({
      path: "type",
      message: `${quoted(Object.keys(COMPANY_TYPES))} 중 하나여야 합니다.`,
    });
  }
  if (Object.hasOwn(input, "fair")) checkFair(input.fair, errors);
  if (Object.hasOwn(input, "facts")) {
    checkFacts(input.facts, errors, warnings, options);
  }

  if (errors.length > 0) return { ok: false, errors, warnings };
  return { ok: true, company: input as unknown as Company, warnings };
}
