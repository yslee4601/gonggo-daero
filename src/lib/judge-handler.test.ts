import { describe, expect, it, vi } from "vitest";
import type { AskModel } from "./ai/client";
import { handleJudge, todayInSeoul } from "./judge-handler";
import { NOT_READY_MESSAGE } from "./judge-request";

// 공고 글은 지어낸 것이다.
const POSTING = "[판교] 회계 담당자(신입)\n지원자격: 경력 3년 이상\n근무지: 경기 성남시 분당구";
const TODAY = "2026-11-21";

function post(body: unknown, raw?: string): Request {
  return new Request("http://localhost/api/judge", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: raw ?? JSON.stringify(body),
  });
}

const ENTRY_ASK: AskModel = async () => ({
  candidates: [
    { source: "posting", where: "제목", text: "[판교] 회계 담당자(신입)", value: "신입가능" },
    { source: "posting", where: "지원자격", text: "지원자격: 경력 3년 이상", value: "경력만" },
  ],
});

function deps(ask: AskModel = ENTRY_ASK) {
  return { ask, today: () => TODAY, log: vi.fn<(line: string) => void>() };
}

function expectJsonNoStore(response: Response) {
  expect(response.headers.get("content-type")).toMatch(/^application\/json/);
  expect(response.headers.get("cache-control")).toBe("no-store");
}

describe("판정 주소 — 성공", () => {
  it("올바른 신입 지원 가능 요청이면 200과 엔진의 판정을 돌려준다", async () => {
    const response = await handleJudge(post({ posting: POSTING, condition: "entry" }), deps());

    expect(response.status).toBe(200);
    expectJsonNoStore(response);
    const body = await response.json();
    expect(Object.keys(body).sort()).toEqual(["aiFailed", "dropped", "masked", "tooLong", "verdict"]);
    expect(body.verdict.code).toBe("CONFLICT");
    expect(body.verdict.questions).toEqual([
      "제목은 신입, 지원자격은 경력으로 되어 있는데, 신입도 지원할 수 있나요?",
    ]);
    expect(body.aiFailed).toBe(false);
    expect(body.tooLong).toBe(false);
  });

  it("근거의 기준일은 deps.today가 돌려준 날이다", async () => {
    const response = await handleJudge(post({ posting: POSTING, condition: "entry" }), deps());
    const body = await response.json();

    expect(body.verdict.evidence.length).toBeGreaterThan(0);
    for (const evidence of body.verdict.evidence) expect(evidence.asOf).toBe(TODAY);
  });

  it("요청에 기준일을 넣어도 무시하고 deps.today를 쓴다", async () => {
    const response = await handleJudge(
      post({ posting: POSTING, condition: "entry", asOf: "1999-01-01" }),
      deps(),
    );
    const body = await response.json();

    expect(body.verdict.evidence[0].asOf).toBe(TODAY);
  });
});

describe("판정 주소 — 거절", () => {
  it("JSON이 아닌 본문이면 400과 메시지를 돌려준다", async () => {
    const d = deps();
    const response = await handleJudge(post(null, "{posting: 깨진"), d);

    expect(response.status).toBe(400);
    expectJsonNoStore(response);
    const body = await response.json();
    expect(body).toEqual({ message: expect.stringMatching(/[가-힣]/) });
  });

  it("고용형태 조건이면 422와 준비 중 메시지를 돌려주고 AI를 부르지 않는다", async () => {
    const ask = vi.fn(ENTRY_ASK);
    const response = await handleJudge(post({ posting: POSTING, condition: "employment" }), deps(ask));

    expect(response.status).toBe(422);
    expectJsonNoStore(response);
    expect(await response.json()).toEqual({ message: NOT_READY_MESSAGE });
    expect(ask).not.toHaveBeenCalled();
  });

  it("공고 글이 없으면 400이다", async () => {
    const response = await handleJudge(post({ condition: "entry" }), deps());

    expect(response.status).toBe(400);
    expectJsonNoStore(response);
  });
});

describe("판정 주소 — AI 실패", () => {
  it("AI가 실패해도 200이고 aiFailed를 알리되, aiError는 내보내지 않고 기록에만 남긴다", async () => {
    const d = deps(async () => {
      throw new Error("AI API 오류: 401 authentication_error");
    });

    const response = await handleJudge(post({ posting: POSTING, condition: "location" }), d);

    expect(response.status).toBe(200);
    expectJsonNoStore(response);
    const body = await response.json();
    expect(body.aiFailed).toBe(true);
    expect(body).not.toHaveProperty("aiError");
    expect(JSON.stringify(body)).not.toContain("authentication_error");

    expect(d.log).toHaveBeenCalledTimes(1);
    const line = d.log.mock.calls[0][0];
    expect(line).toContain("AI API 오류: 401 authentication_error");
    expect(line).toContain("location");
    for (const piece of POSTING.split("\n")) expect(line).not.toContain(piece);
  });

  it("AI가 성공하면 기록을 남기지 않는다", async () => {
    const d = deps();

    await handleJudge(post({ posting: POSTING, condition: "entry" }), d);

    expect(d.log).not.toHaveBeenCalled();
  });

  it("log가 없어도 AI 실패를 처리한다", async () => {
    const response = await handleJudge(post({ posting: POSTING, condition: "entry" }), {
      ask: async () => {
        throw new Error("AI API 오류: 500 api_error");
      },
      today: () => TODAY,
    });

    expect(response.status).toBe(200);
    expect((await response.json()).aiFailed).toBe(true);
  });
});

describe("서울 날짜", () => {
  it("UTC로는 아직 전날인 때도 서울 날짜를 돌려준다", () => {
    // UTC 2026-11-20 15:30 = 서울 2026-11-21 00:30
    expect(todayInSeoul(new Date("2026-11-20T15:30:00Z"))).toBe("2026-11-21");
  });

  it("서울 자정 직전은 그날이다", () => {
    // UTC 2026-11-20 14:59 = 서울 2026-11-20 23:59
    expect(todayInSeoul(new Date("2026-11-20T14:59:00Z"))).toBe("2026-11-20");
  });

  it("인자 없이 부르면 YYYY-MM-DD 모양이다", () => {
    expect(todayInSeoul()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
