/**
 * 화면에서 판정 주소(/api/judge)를 부르는 곳. 브라우저에서 돈다.
 *
 * - 서버 전용 파일(src/lib/ai, judge-posting 등)을 불러오지 않는다. 타입과, 아무것도 불러오지 않는
 *   judge-request.ts의 회사 id 검사만 가져온다.
 * - 서버의 답을 그대로 믿지 않고 판정 틀(src/types.ts의 Verdict)에 맞는지 본다.
 * - 실패하면 던지지 않고, 화면에 그대로 낼 수 있는 쉬운 안내문을 돌려준다.
 */
import type { Condition, Evidence, Verdict, VerdictCode } from "@/types";
import { isCompanyId } from "./judge-request";

/** 화면에서 받은 입력 */
export interface JudgeDraft {
  posting: string;
  comparison: string;
  condition: Condition;
  /** 화면에서 고른 회사의 id. 비어 있으면 보내지 않고, 서버는 공고 글에서 찾은 회사를 후보로만 알린다. */
  companyId?: string;
}

/** 공고에서 찾은 회사 후보. 사용자가 고르면 id를 보내 다시 판정한다. */
export interface CompanyCandidate {
  id: string;
  name: string;
  detail?: string;
}

/** 어느 회사의 공식 자료와 대조했는지, 또는 사용자가 고를 후보 */
export type CompanyNote =
  | { status: "matched"; id: string; name: string; by: "chosen" }
  | { status: "candidates"; candidates: CompanyCandidate[] }
  | { status: "none" };

/** 판정과 함께 화면에 알릴 것 */
export interface JudgeNotes {
  /** AI에 보내기 전에 가린 연락처 개수 */
  masked: { phone: number; email: number; name: number };
  /** AI가 찾았지만 검사를 통과하지 못해 쓰지 않은 문장 수 */
  discarded: number;
  /** AI가 공고를 읽지 못했다 */
  aiFailed: boolean;
  /** 글이 너무 길어 AI에 보내지 않았다 */
  tooLong: boolean;
  /** 어느 회사의 공식 자료와 대조했나, 또는 고를 후보 */
  company: CompanyNote;
}

export type JudgeOutcome =
  | { ok: true; verdict: Verdict; notes: JudgeNotes }
  | { ok: false; message: string; retryAfterMs?: number };

const AI_FAILED_AGAIN =
  "AI가 공고를 다시 읽지 못했어요. 앞의 판정을 그대로 두었어요. 잠시 뒤 다시 시도해 주세요.";

/**
 * 결과 화면에서 (회사를 골라) 다시 받은 답을 쓸 수 없으면 그 안내를 돌려준다. 쓸 수 있으면 undefined.
 * 요청이 실패했거나 AI가 공고를 읽지 못한 답이면, 이미 보여 준 판정을 그 답으로 바꾸지 않고 안내만 보여 준다.
 * (입력 화면에서 처음 판정할 때는 AI가 읽지 못한 답도 그대로 보여 준다.)
 */
export function rejudgeIssue(outcome: JudgeOutcome): string | undefined {
  if (!outcome.ok) return outcome.message;
  return outcome.notes.aiFailed ? AI_FAILED_AGAIN : undefined;
}

type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

/**
 * 가장 마지막에 시작한 일만 '지금 것'으로 치는 표시.
 * 판정을 기다리는 동안 입력이나 화면이 바뀌면 cancel()을 불러, 늦게 온 답을 버리게 한다.
 */
export function createLatestOnly() {
  let current = 0;
  return {
    /** 새 일을 시작한다. 돌려받은 번호로 나중에 isCurrent를 묻는다. */
    start(): number {
      current += 1;
      return current;
    },
    /** 이 번호의 일이 아직 가장 마지막에 시작한 일인지 */
    isCurrent(ticket: number): boolean {
      return ticket === current;
    },
    /** 진행 중이던 일을 모두 지난 일로 만든다. */
    cancel(): void {
      current += 1;
    },
  };
}

const JUDGE_URL = "/api/judge";

function retryDelay(header: string | null): number {
  if (!header) return 60_000;
  const wait = /^\d+$/.test(header) ? Number(header) * 1000 : Date.parse(header) - Date.now();
  return Number.isFinite(wait) ? Math.max(1000, Math.min(wait, 2_147_483_647)) : 60_000;
}

const SEND_FAILED = "판정 요청을 보내지 못했어요. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.";
const JUDGE_FAILED = "판정하지 못했어요. 잠시 뒤 다시 시도해 주세요.";
const UNREADABLE = "판정 결과를 읽지 못했어요. 잠시 뒤 다시 시도해 주세요.";

// 타입(src/types.ts)에 값이 늘거나 줄면 여기서 컴파일 오류가 나도록 Record로 둔다.
const CONDITIONS: Record<Condition, true> = { entry: true, location: true, employment: true, pay: true };
const CODES: Record<VerdictCode, true> = {
  CONFIRMED: true,
  CONFLICT: true,
  NOT_COMPARABLE: true,
  NO_EVIDENCE: true,
};
const EVIDENCE_KINDS: Record<Evidence["kind"], true> = { posting: true, official: true, calc: true };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStringList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function isOneOf(value: unknown, allowed: Record<string, true>): boolean {
  return typeof value === "string" && Object.hasOwn(allowed, value);
}

function isEvidence(value: unknown): value is Evidence {
  return (
    isRecord(value) &&
    isOneOf(value.kind, EVIDENCE_KINDS) &&
    typeof value.text === "string" &&
    typeof value.sourceName === "string" &&
    typeof value.asOf === "string" &&
    (value.sourceUrl === undefined || typeof value.sourceUrl === "string")
  );
}

function isVerdict(value: unknown): value is Verdict {
  return (
    isRecord(value) &&
    isOneOf(value.condition, CONDITIONS) &&
    isOneOf(value.code, CODES) &&
    typeof value.reason === "string" &&
    Array.isArray(value.evidence) &&
    value.evidence.every(isEvidence) &&
    isStringList(value.questions) &&
    isStringList(value.aiWritten) &&
    (value.headline === undefined || typeof value.headline === "string")
  );
}

function count(value: unknown): number {
  return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : 0;
}

function isFilledString(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

function readCandidate(value: unknown): CompanyCandidate | undefined {
  if (isRecord(value) && isCompanyId(value.id) && isFilledString(value.name)) {
    return { id: value.id, name: value.name, ...(isFilledString(value.detail) ? { detail: value.detail } : {}) };
  }
  return undefined;
}

/**
 * 서버가 알린 회사를 읽는다. 모양이 틀리면 회사를 찾지 못한 것으로 본다.
 * 후보는 모양이 맞는 것만 남기고, 남은 것이 없으면 찾지 못한 것으로 본다.
 */
function readCompany(value: unknown): CompanyNote {
  if (isRecord(value)) {
    if (value.status === "matched" && value.by === "chosen") {
      const company = readCandidate(value);
      if (company) return { status: "matched", ...company, by: "chosen" };
    }
    if (value.status === "candidates" && Array.isArray(value.candidates)) {
      const candidates = value.candidates
        .map(readCandidate)
        .filter((item): item is CompanyCandidate => item !== undefined);
      if (candidates.length > 0) return { status: "candidates", candidates };
    }
  }
  return { status: "none" };
}

function readNotes(body: Record<string, unknown>): JudgeNotes {
  const masked = isRecord(body.masked) ? body.masked : {};
  const dropped = Array.isArray(body.dropped) ? body.dropped : [];
  return {
    masked: { phone: count(masked.phone), email: count(masked.email), name: count(masked.name) },
    // 'value-not-in-text'는 문장은 남기고 값 하나만 지운 것이라, 쓰지 않은 문장으로 세지 않는다.
    discarded: dropped.filter((item) => isRecord(item) && item.reason !== "value-not-in-text").length,
    aiFailed: body.aiFailed === true,
    tooLong: body.tooLong === true,
    company: readCompany(body.company),
  };
}

/**
 * 공고와 조건을 서버에 보내 판정을 받는다.
 * fetchFn은 테스트에서 네트워크 대신 쓴다.
 */
export async function requestJudgement(
  draft: JudgeDraft,
  fetchFn: FetchLike = (url, init) => fetch(url, init),
): Promise<JudgeOutcome> {
  const payload: { posting: string; comparison?: string; condition: Condition; companyId?: string } = {
    posting: draft.posting,
    condition: draft.condition,
  };
  if (draft.comparison.trim() !== "") payload.comparison = draft.comparison;
  if (typeof draft.companyId === "string" && draft.companyId !== "") payload.companyId = draft.companyId;

  let response: Response;
  try {
    response = await fetchFn(JUDGE_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(45_000),
    });
  } catch {
    return { ok: false, message: SEND_FAILED };
  }

  const body: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const message = isRecord(body) && typeof body.message === "string" ? body.message.trim() : "";
    if (response.status === 429) {
      return { ok: false, message: message || "요청 한도에 도달했어요.", retryAfterMs: retryDelay(response.headers.get("retry-after")) };
    }
    return { ok: false, message: message || JUDGE_FAILED };
  }
  if (!isRecord(body) || !isVerdict(body.verdict)) {
    return { ok: false, message: UNREADABLE };
  }
  return { ok: true, verdict: body.verdict, notes: readNotes(body) };
}
