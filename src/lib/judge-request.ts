/**
 * 판정 요청 본문 읽기. 화면이 /api/judge로 보낸 JSON을 검사해 judgePosting에 넘길 값으로 바꾼다.
 * 거절할 때는 구직자가 읽을 수 있는 쉬운 한국어 문장을 돌려준다.
 */
import type { Condition } from "@/types";

/** 지금 판정할 수 있는 조건 */
export type ReadyCondition = "entry" | "location";

export interface JudgeRequestValue {
  posting: string;
  comparison?: string;
  condition: ReadyCondition;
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
  "이 조건은 아직 준비 중입니다. 지금은 '신입 지원 가능'과 '실제 근무지'를 볼 수 있습니다.";

const ALL_CONDITIONS: readonly Condition[] = ["entry", "location", "employment", "pay"];
const READY: readonly string[] = ["entry", "location"];

const fail = (status: 400 | 422, message: string): ParseResult => ({ ok: false, status, message });

export function parseJudgeRequest(body: unknown): ParseResult {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return fail(400, "요청 형식이 올바르지 않습니다. 화면을 새로 고친 뒤 다시 시도해 주세요.");
  }
  const { posting, comparison, condition } = body as Record<string, unknown>;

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

  const value: JudgeRequestValue = { posting, condition: condition as ReadyCondition };
  if (typeof comparison === "string" && comparison.trim() !== "") value.comparison = comparison;
  return { ok: true, value };
}
