/**
 * AI API를 부르는 유일한 파일 (기준 문서 8장). 서버에서만 쓴다.
 * 화면 코드(클라이언트 컴포넌트)에서 이 파일을 불러오지 않는다. 키가 브라우저로 가면 안 된다.
 *
 * - 키는 환경변수 ANTHROPIC_API_KEY, 모델은 AI_MODEL에서만 읽는다.
 * - 키·요청·공고 글을 기록(로그)에 남기지 않는다. 오류에는 상태 코드와 오류 종류만 담는다.
 * - SDK 없이 fetch로 Messages API를 부른다. 새 라이브러리를 들이지 않기 위해서다.
 */

export interface AskRequest {
  system: string;
  user: string;
  toolName: string;
  toolDescription: string;
  /** 도구 입력의 JSON Schema. AI는 이 틀에 맞춰 답한다. */
  schema: Record<string, unknown>;
}

/** AI에게 한 번 묻고, 정해진 틀(도구 입력)로 받은 값을 돌려준다. 테스트에서는 가짜로 바꾼다. */
export type AskModel = (request: AskRequest) => Promise<unknown>;

export const DEFAULT_MODEL = "claude-haiku-5-5";
const API_URL = "https://api.anthropic.com/v1/messages";
const API_VERSION = "2026-10-21";
/** 문장 몇 개를 담을 만큼만. 공고 한 건에서 뽑는 문장은 많지 않다. */
const MAX_TOKENS = 2048;
const DEFAULT_TIMEOUT_MS = 20_000;

type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export interface AskClaudeOptions {
  /** 테스트에서 네트워크 대신 쓸 fetch */
  fetch?: FetchLike;
  /** 테스트에서 process.env 대신 쓸 값 */
  env?: Record<string, string | undefined>;
  timeoutMs?: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** API 오류 응답에서 오류 종류(예: rate_limit_error)만 꺼낸다. 설명문은 버린다. */
async function errorType(response: Response): Promise<string> {
  try {
    const body: unknown = await response.json();
    const type = isRecord(body) && isRecord(body.error) ? body.error.type : undefined;
    return typeof type === "string" && /^[a-z_]{1,64}$/.test(type) ? type : "unknown_error";
  } catch {
    return "unknown_error";
  }
}

export function createAskClaude(options: AskClaudeOptions = {}): AskModel {
  return async (request) => {
    const env = options.env ?? process.env;
    const apiKey = env.ANTHROPIC_API_KEY?.trim();
    if (!apiKey) {
      throw new Error("AI 키가 설정되지 않았습니다. 환경변수 ANTHROPIC_API_KEY를 넣어 주세요.");
    }
    const model = env.AI_MODEL?.trim() || DEFAULT_MODEL;
    const fetchFn: FetchLike = options.fetch ?? fetch;
    const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

    const body = {
      model,
      max_tokens: MAX_TOKENS,
      system: request.system,
      messages: [{ role: "user", content: request.user }],
      tools: [
        {
          name: request.toolName,
          description: request.toolDescription,
          input_schema: request.schema,
        },
      ],
      // 이 도구를 반드시 부르게 해서, 답이 늘 정해진 틀(JSON)로 오게 한다.
      tool_choice: { type: "tool", name: request.toolName },
    };

    let response: Response;
    try {
      response = await fetchFn(API_URL, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": apiKey,
          "anthropic-version": API_VERSION,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      const name = error instanceof Error ? error.name : "";
      if (name === "TimeoutError" || name === "AbortError") {
        throw new Error(`AI 응답이 ${Math.round(timeoutMs / 1000)}초 안에 오지 않았습니다 (시간 초과).`);
      }
      throw new Error("AI API에 연결하지 못했습니다.");
    }

    if (!response.ok) {
      throw new Error(`AI API 오류: ${response.status} ${await errorType(response)}`);
    }

    const message: unknown = await response.json().catch(() => null);
    if (!isRecord(message) || !Array.isArray(message.content)) {
      throw new Error("AI 응답의 틀이 예상과 다릅니다.");
    }
    if (message.stop_reason === "max_tokens") {
      throw new Error("AI 응답이 길이 한도(max_tokens)에서 잘렸습니다.");
    }
    const toolUse = message.content.find(
      (block: unknown) =>
        isRecord(block) && block.type === "tool_use" && block.name === request.toolName,
    );
    if (!isRecord(toolUse) || !("input" in toolUse)) {
      const stop = typeof message.stop_reason === "string" ? message.stop_reason : "unknown";
      throw new Error(`AI가 정해진 틀로 답하지 않았습니다 (stop_reason: ${stop}).`);
    }
    return toolUse.input;
  };
}

/** 실제 서비스에서 쓰는 AI 호출 */
export const askClaude: AskModel = (request) => createAskClaude()(request);
