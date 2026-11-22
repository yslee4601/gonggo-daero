import { describe, expect, it, vi } from "vitest";
import { createAskClaude, type AskRequest } from "./client";

// 키는 지어낸 값이다. 실제 API를 부르지 않는다.
const FAKE_KEY = "test-key-not-real";

const REQUEST: AskRequest = {
  system: "시스템 지시",
  user: "공고 글",
  schema: {
    type: "object",
    properties: { candidates: { type: "array" } },
    required: ["candidates"],
    additionalProperties: false,
  },
};

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const PAYLOAD = { candidates: [{ text: "경력 3년 이상" }] };

/** 정해진 틀(JSON)로 답한 응답. 생각 블록이 앞에 올 수 있다. */
const JSON_ANSWER = {
  id: "msg_test",
  type: "message",
  role: "assistant",
  stop_reason: "end_turn",
  content: [
    { type: "thinking", thinking: "", signature: "sig" },
    { type: "text", text: JSON.stringify(PAYLOAD) },
  ],
};

function sentBody(fetchFn: ReturnType<typeof vi.fn>): Record<string, unknown> {
  const [, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
  return JSON.parse(init.body as string);
}

describe("AI 호출 — 키와 모델", () => {
  it("키가 없으면 네트워크를 부르기 전에 분명한 오류를 낸다", async () => {
    const fetchFn = vi.fn();
    const ask = createAskClaude({ fetch: fetchFn, env: {} });

    await expect(ask(REQUEST)).rejects.toThrow("ANTHROPIC_API_KEY");
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("키가 빈 글자여도 네트워크를 부르지 않는다", async () => {
    const fetchFn = vi.fn();
    const ask = createAskClaude({ fetch: fetchFn, env: { ANTHROPIC_API_KEY: "  " } });

    await expect(ask(REQUEST)).rejects.toThrow("ANTHROPIC_API_KEY");
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("모델 이름은 AI_MODEL에서 읽고, 답을 JSON 틀(output_config.format)로 받게 해서 보낸다", async () => {
    const fetchFn = vi.fn(async () => jsonResponse(200, JSON_ANSWER));
    const ask = createAskClaude({
      fetch: fetchFn,
      env: { ANTHROPIC_API_KEY: FAKE_KEY, AI_MODEL: "claude-test-model" },
    });

    await ask(REQUEST);

    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.anthropic.com/v1/messages");
    expect(init.method).toBe("POST");
    const headers = init.headers as Record<string, string>;
    expect(headers["x-api-key"]).toBe(FAKE_KEY);
    expect(headers["anthropic-version"]).toBe("2026-10-21");
    expect(init.signal).toBeInstanceOf(AbortSignal);

    const body = sentBody(fetchFn);
    expect(body.model).toBe("claude-test-model");
    expect(body.system).toBe("시스템 지시");
    expect(body.messages).toEqual([{ role: "user", content: "공고 글" }]);
    expect((body.output_config as { format: unknown }).format).toEqual({
      type: "json_schema",
      schema: REQUEST.schema,
    });
    // 모집분야가 열여섯 곳인 긴 공고(약 8,000자)의 급여 문장은 생각을 더해 4,096토큰을 넘었다 (실제 호출, 11-22).
    // 넉넉히 두되 한 번의 호출이 쓸 수 있는 값에는 한도를 둔다.
    expect(body.max_tokens).toBeGreaterThanOrEqual(8000);
    expect(body.max_tokens).toBeLessThanOrEqual(16000);
    expect(body).not.toHaveProperty("temperature");
  });

  it.each(["claude-haiku-5-5", "claude-opus-5-5", "claude-sonnet-5-5"])(
    "%s에도 같은 요청을 보낸다 (도구 강제 호출을 쓰지 않는다)",
    async (model) => {
      const fetchFn = vi.fn(async () => jsonResponse(200, JSON_ANSWER));
      const ask = createAskClaude({ fetch: fetchFn, env: { ANTHROPIC_API_KEY: FAKE_KEY, AI_MODEL: model } });

      await ask(REQUEST);

      const body = sentBody(fetchFn);
      expect(body.model).toBe(model);
      expect(body).not.toHaveProperty("tools");
      expect(body).not.toHaveProperty("tool_choice");
    },
  );

  it("깊이 생각하도록 effort를 high로 보낸다 (실제 호출에서 놓치던 사례가 이 설정으로 사라졌다)", async () => {
    let sent: { output_config?: { effort?: string } } = {};
    const ask = createAskClaude({
      env: { ANTHROPIC_API_KEY: "test-key" },
      fetch: async (_url, init) => {
        sent = JSON.parse(String(init.body));
        return jsonResponse(200, JSON_ANSWER);
      },
    });

    await ask(REQUEST);

    expect(sent.output_config?.effort).toBe("high");
  });

  it("AI_MODEL이 없으면 claude-haiku-5-5를 쓴다", async () => {
    const fetchFn = vi.fn(async () => jsonResponse(200, JSON_ANSWER));
    const ask = createAskClaude({ fetch: fetchFn, env: { ANTHROPIC_API_KEY: FAKE_KEY } });

    await ask(REQUEST);

    expect(sentBody(fetchFn).model).toBe("claude-haiku-5-5");
  });
});

describe("AI 호출 — 답 읽기", () => {
  it("글 블록의 JSON을 읽어 돌려준다", async () => {
    const ask = createAskClaude({
      fetch: async () => jsonResponse(200, JSON_ANSWER),
      env: { ANTHROPIC_API_KEY: FAKE_KEY },
    });

    await expect(ask(REQUEST)).resolves.toEqual(PAYLOAD);
  });

  it("글 블록이 JSON이 아니면 오류를 낸다", async () => {
    const ask = createAskClaude({
      fetch: async () =>
        jsonResponse(200, { ...JSON_ANSWER, content: [{ type: "text", text: "모르겠어요" }] }),
      env: { ANTHROPIC_API_KEY: FAKE_KEY },
    });

    await expect(ask(REQUEST)).rejects.toThrow("JSON");
  });

  it("글 블록이 없으면 오류를 낸다", async () => {
    const ask = createAskClaude({
      fetch: async () => jsonResponse(200, { ...JSON_ANSWER, content: [] }),
      env: { ANTHROPIC_API_KEY: FAKE_KEY },
    });

    await expect(ask(REQUEST)).rejects.toThrow();
  });

  it("답이 길이 한도에서 잘리면 오류를 낸다", async () => {
    const ask = createAskClaude({
      fetch: async () => jsonResponse(200, { ...JSON_ANSWER, stop_reason: "max_tokens" }),
      env: { ANTHROPIC_API_KEY: FAKE_KEY },
    });

    await expect(ask(REQUEST)).rejects.toThrow("max_tokens");
  });

  it("AI가 답을 거절하면 오류를 낸다", async () => {
    const ask = createAskClaude({
      fetch: async () => jsonResponse(200, { ...JSON_ANSWER, stop_reason: "refusal" }),
      env: { ANTHROPIC_API_KEY: FAKE_KEY },
    });

    await expect(ask(REQUEST)).rejects.toThrow("refusal");
  });

  it("오류 응답이면 상태 코드와 오류 종류만 담고, 키·요청·공고 글은 담지 않는다", async () => {
    const ask = createAskClaude({
      fetch: async () =>
        jsonResponse(429, {
          type: "error",
          error: { type: "rate_limit_error", message: "공고 글 내용이 섞인 긴 설명" },
        }),
      env: { ANTHROPIC_API_KEY: FAKE_KEY },
    });

    const error: Error = await ask(REQUEST).then(
      () => new Error("오류가 나야 한다"),
      (caught: Error) => caught,
    );

    expect(error.message).toContain("429");
    expect(error.message).toContain("rate_limit_error");
    expect(error.message).not.toContain(FAKE_KEY);
    expect(error.message).not.toContain("공고 글");
    expect(error.message).not.toContain("시스템 지시");
  });

  it("오류 응답이 JSON이 아니어도 상태 코드를 담은 오류를 낸다", async () => {
    const ask = createAskClaude({
      fetch: async () => new Response("bad gateway", { status: 502 }),
      env: { ANTHROPIC_API_KEY: FAKE_KEY },
    });

    await expect(ask(REQUEST)).rejects.toThrow("502");
  });

  it("시간 안에 답이 없으면 기다리지 않고 오류를 낸다", async () => {
    const ask = createAskClaude({
      fetch: (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
        }),
      env: { ANTHROPIC_API_KEY: FAKE_KEY },
      timeoutMs: 10,
    });

    await expect(ask(REQUEST)).rejects.toThrow("시간");
  });
});
