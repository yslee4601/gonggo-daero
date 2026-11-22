import { readClovaPage } from "../clova-ocr";

/**
 * AI API를 부르는 유일한 파일 (기준 문서 8장). 서버에서만 쓴다.
 * 화면 코드(클라이언트 컴포넌트)에서 이 파일을 불러오지 않는다. 키가 브라우저로 가면 안 된다.
 *
 * - Claude는 ANTHROPIC_API_KEY와 AI_MODEL, CLOVA OCR은 도메인 호출 주소와 키를 서버 환경변수에서 읽는다.
 * - 키·요청·공고 글을 기록(로그)에 남기지 않는다. 오류에는 상태 코드와 오류 종류만 담는다.
 * - SDK 없이 fetch로 Messages API를 부른다. 새 라이브러리를 들이지 않기 위해서다.
 * - 답은 JSON 틀(output_config.format)로 받는다. 도구 강제 호출(tool_choice)은 일부 모델
 *   (claude-opus-5-5, claude-sonnet-5-5 등)에서 거절되므로 쓰지 않는다. 그래서 AI_MODEL만 바꿔도 된다.
 */

export interface AskRequest {
  system: string;
  user: string;
  /** 답의 JSON Schema. AI는 이 틀에 맞춰 답한다. 모든 object에 additionalProperties: false가 있어야 한다. */
  schema: Record<string, unknown>;
}

/** AI에게 한 번 묻고, 정해진 틀(JSON)로 받은 값을 돌려준다. 테스트에서는 가짜로 바꾼다. */
export type AskModel = (request: AskRequest) => Promise<unknown>;

export const DEFAULT_MODEL = "claude-haiku-5-5";
const API_URL = "https://api.anthropic.com/v1/messages";
const API_VERSION = "2026-10-21";
/**
 * AI가 한 번에 쓸 수 있는 답의 길이. 생각(thinking)도 이 한도에 들어간다.
 * 실제 호출로 잰 값 (2026-11-22, EFFORT "high"):
 *   모집분야 6곳, 약 2,700자 공고의 급여: 2,042토큰, 8.8초
 *   모집분야 16곳, 약 8,000자 공고의 급여: 4,096토큰에서 잘려 판정 실패 ("AI가 공고를 읽지 못했습니다")
 * 붙여 넣을 수 있는 글은 12,000자까지라(MAX_TEXT_LENGTH) 그 길이의 공고도 담을 만큼 둔다.
 * 쓴 만큼만 값을 내므로 한도를 올려도 짧은 공고의 값은 그대로다.
 */
const MAX_TOKENS = 12_000;
/**
 * 답하기 전에 얼마나 깊이 생각할지. 모델이 필요할 때만 더 생각한다 (쉬운 공고에서는 생각하지 않아 느려지지 않는다).
 * 실제 호출로 잰 값 (2026-11-21, 지어낸 공고 36건을 3번씩):
 *   claude-haiku-5-5, 이 값을 보내지 않음  105/108 맞음, 평균 1.7초
 *   claude-haiku-5-5, "high"                108/108 맞음, 평균 2.3초
 *   claude-sonnet-5-5, 이 값을 보내지 않음 108/108 맞음, 평균 2.3초 (값은 16배쯤)
 * 놓치던 사례는 다른 문장에 '정규직'이 섞여 있을 때 '고용형태: 계약직' 줄을 건너뛴 것이었다.
 */
const EFFORT = "high";
/**
 * AI 답을 기다리는 시간. 긴 공고는 답이 길어 20초를 넘는다 (위의 16곳 공고는 4,096토큰까지 14.3초).
 * 화면은 판정 요청을 45초까지 기다린다(src/lib/judge-api.ts). 그보다 짧아야 화면이 실패 안내를 받을 수 있다.
 */
const DEFAULT_TIMEOUT_MS = 40_000;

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
      // 답을 이 JSON Schema에 맞는 글 하나로만 받는다.
      output_config: { effort: EFFORT, format: { type: "json_schema", schema: request.schema } },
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
    if (message.stop_reason === "refusal") {
      throw new Error("AI가 답을 거절했습니다 (stop_reason: refusal).");
    }
    // 생각(thinking) 블록이 앞에 올 수 있다. JSON은 글(text) 블록에 있다.
    const textBlock = message.content.find(
      (block: unknown) => isRecord(block) && block.type === "text" && typeof block.text === "string",
    );
    if (!isRecord(textBlock)) {
      throw new Error("AI 응답에 글 블록이 없습니다.");
    }
    try {
      return JSON.parse(textBlock.text as string) as unknown;
    } catch {
      throw new Error("AI 응답이 JSON 틀로 읽히지 않습니다.");
    }
  };
}

/** 실제 서비스에서 쓰는 AI 호출 */
export const askClaude: AskModel = (request) => createAskClaude()(request);

export function clovaConfigured() {
  const enabled = process.env.VERCEL === "1"
    ? process.env.VERCEL_ENV === "production"
    : process.env.NODE_ENV !== "production";
  return enabled && Boolean(process.env.CLOVA_OCR_INVOKE_URL && process.env.CLOVA_OCR_SECRET);
}

export function isAllowedOcrHost(host: string | null) {
  if (process.env.VERCEL === "1") return host === "gonggo-daero.vercel.app";
  return host !== null && /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host);
}

export async function recognizeClova(bytes: Uint8Array<ArrayBuffer>, format: "png" | "jpg", signal: AbortSignal) {
  const endpoint = new URL(process.env.CLOVA_OCR_INVOKE_URL!);
  if (endpoint.protocol !== "https:" || !endpoint.hostname.endsWith(".apigw.ntruss.com") || endpoint.username || endpoint.password) {
    throw new Error("invalid OCR endpoint");
  }
  if (!endpoint.pathname.endsWith("/general")) endpoint.pathname = endpoint.pathname.replace(/\/$/, "") + "/general";
  const form = new FormData();
  form.set("message", JSON.stringify({
    version: "V2", requestId: crypto.randomUUID(), timestamp: Date.now(), lang: "ko",
    enableTableDetection: true, images: [{ name: "posting", format }],
  }));
  form.set("file", new Blob([bytes], { type: format === "jpg" ? "image/jpeg" : "image/png" }), "posting." + format);
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "X-OCR-SECRET": process.env.CLOVA_OCR_SECRET! },
    body: form,
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.any([signal, AbortSignal.timeout(45_000)]),
  });
  if (!response.ok) throw new Error("OCR request failed");
  const result = await response.json();
  return readClovaPage(result.images[0]);
}
