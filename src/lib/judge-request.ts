/**
 * 판정 요청 본문 읽기. 화면이 /api/judge로 보낸 JSON을 검사해 judgePosting에 넘길 값으로 바꾼다.
 * 거절할 때는 구직자가 읽을 수 있는 쉬운 한국어 문장을 돌려준다.
 */
import type { Condition } from "@/types";

/** 지금 판정할 수 있는 조건 */
export type ReadyCondition = "entry" | "location" | "employment";

export interface JudgeRequestValue {
  posting: string;
  comparison?: string;
  condition: ReadyCondition;
  /** 화면에서 고른 회사의 id (data/companies의 파일 이름). 없으면 공고 글에서 회사를 찾는다. */
  companyId?: string;
}

export type ParseResult =
  | { ok: true; value: JudgeRequestValue }
  | { ok: false; status: 400 | 422; message: string };

/**
 * 한 칸에 받는 최대 글자 수. 일의 양만 묶는다.
 * judgePosting은 연락처를 가린 뒤 12,000자 한도를 따로 둔다.
 */
export const MAX_INPUT_LENGTH = 30_000;

export const NOT_READY_MESSAGE =
  "이 조건은 아직 준비 중입니다. 지금은 '신입 지원 가능', '실제 근무지', '고용형태·전환'을 볼 수 있습니다.";

const ALL_CONDITIONS: readonly Condition[] = ["entry", "location", "employment", "pay"];
const READY: readonly string[] = ["entry", "location", "employment"];

/** 회사 id 모양 (schema.ts의 id 규칙과 같다). 길이는 64자까지만 받는다. */
const COMPANY_ID_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const MAX_COMPANY_ID_LENGTH = 64;

/** 회사 id 모양이 맞는지 (영문 소문자·숫자·붙임표, 64자까지). 화면 쪽(judge-api.ts)도 이 규칙을 쓴다. */
export function isCompanyId(value: unknown): value is string {
  return typeof value === "string" && value.length <= MAX_COMPANY_ID_LENGTH && COMPANY_ID_PATTERN.test(value);
}

const fail = (status: 400 | 422, message: string): ParseResult => ({ ok: false, status, message });

export function parseJudgeRequest(body: unknown): ParseResult {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return fail(400, "요청 형식이 올바르지 않습니다. 화면을 새로 고친 뒤 다시 시도해 주세요.");
  }
  const { posting, comparison, condition, companyId } = body as Record<string, unknown>;

  if (typeof condition !== "string" || !(ALL_CONDITIONS as readonly string[]).includes(condition)) {
    return fail(400, "확인할 조건을 골라 주세요.");
  }
  if (!READY.includes(condition)) {
    return fail(422, NOT_READY_MESSAGE);
  }
  if (typeof posting !== "string") {
    return fail(400, "채용공고 글을 붙여 넣어 주세요.");
  }
  if (comparison !== undefined && comparison !== null && typeof comparison !== "string") {
    return fail(400, "두 번째 게시본은 글로 붙여 넣어 주세요.");
  }
  const tooLong = "붙여 넣은 글이 너무 깁니다. 채용공고 본문만 붙여 넣어 주세요.";
  if (posting.length > MAX_INPUT_LENGTH) return fail(400, tooLong);
  if (typeof comparison === "string" && comparison.length > MAX_INPUT_LENGTH) return fail(400, tooLong);

  const hasCompanyId = companyId !== undefined && companyId !== null;
  if (hasCompanyId && !isCompanyId(companyId)) {
    return fail(400, "고른 회사를 읽지 못했습니다. 화면을 새로 고친 뒤 다시 시도해 주세요.");
  }

  const value: JudgeRequestValue = { posting, condition: condition as ReadyCondition };
  if (typeof comparison === "string" && comparison.trim() !== "") value.comparison = comparison;
  if (typeof companyId === "string") value.companyId = companyId;
  return { ok: true, value };
}
