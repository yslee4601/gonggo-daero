import { describe, expect, it } from "vitest";
import type { Verdict } from "@/types";
import {
  createLatestOnly,
  rejudgeIssue,
  requestJudgement,
  type JudgeDraft,
  type JudgeNotes,
  type JudgeOutcome,
} from "./judge-api";

const draft: JudgeDraft = {
  posting: "회계 담당자(신입)\n지원자격: 경력 3년 이상",
  comparison: "",
  condition: "entry",
};

const verdict: Verdict = {
  condition: "entry",
  code: "CONFLICT",
  reason: "제목은 '신입가능', 지원자격은 '경력만'입니다.",
  evidence: [
    { kind: "posting", text: "회계 담당자(신입)", sourceName: "공고 본문(붙여넣은 글)", asOf: "2026-11-21" },
  ],
  questions: ["제목은 신입가능, 지원자격은 경력만으로 되어 있는데, 신입도 지원할 수 있나요?"],
  aiWritten: [],
};

const serverAnswer = {
  verdict,
  masked: { phone: 2, email: 1, name: 0 },
  dropped: [
    { text: "지어낸 문장", reason: "not-in-posting" },
    { text: "근무지: 아래 참고", reason: "value-not-in-text", field: "sido" },
  ],
  aiFailed: false,
  tooLong: false,
  company: { status: "matched", id: "ganada", name: "가나다전자", by: "chosen" },
};

interface Call {
  url: string;
  init: RequestInit;
}

function fakeFetch(status: number, body: unknown, calls: Call[] = []) {
  return async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const text = typeof body === "string" ? body : JSON.stringify(body);
    return new Response(text, { status, headers: { "content-type": "application/json" } });
  };
}

describe("화면에서 판정 요청하기", () => {
  it.each([["13", 13_000], [null, 60_000], ["invalid", 60_000]])(
    "방화벽의 HTML 429에도 대기 시간을 전달한다 (%s)", async (header, expected) => {
      const headers = new Headers();
      if (typeof header === "string") headers.set("retry-after", header);
      const outcome = await requestJudgement(draft, async () => new Response("Too many requests", { status: 429, headers }));
      expect(outcome).toMatchObject({ ok: false, retryAfterMs: expected });
    },
  );
  it("공고와 조건을 JSON으로 /api/judge에 POST한다", async () => {
    const calls: Call[] = [];
    await requestJudgement(draft, fakeFetch(200, serverAnswer, calls));

    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("/api/judge");
    expect(calls[0].init.method).toBe("POST");
    expect(new Headers(calls[0].init.headers).get("content-type")).toBe("application/json");
    expect(JSON.parse(String(calls[0].init.body))).toEqual({
      posting: draft.posting,
      condition: "entry",
    });
  });

  it("비교 공고가 있으면 함께 보낸다", async () => {
    const calls: Call[] = [];
    await requestJudgement({ ...draft, comparison: "회계 담당자\n지원자격: 경력 무관" }, fakeFetch(200, serverAnswer, calls));

    expect(JSON.parse(String(calls[0].init.body))).toEqual({
      posting: draft.posting,
      comparison: "회계 담당자\n지원자격: 경력 무관",
      condition: "entry",
    });
  });

  it("고른 회사가 있으면 companyId로 함께 보낸다", async () => {
    const calls: Call[] = [];
    await requestJudgement({ ...draft, companyId: "ganada" }, fakeFetch(200, serverAnswer, calls));

    expect(JSON.parse(String(calls[0].init.body))).toEqual({
      posting: draft.posting,
      condition: "entry",
      companyId: "ganada",
    });
  });

  it("고른 회사가 빈 글자면 보내지 않는다", async () => {
    const calls: Call[] = [];
    await requestJudgement({ ...draft, companyId: "" }, fakeFetch(200, serverAnswer, calls));

    expect(JSON.parse(String(calls[0].init.body))).not.toHaveProperty("companyId");
  });

  it("비교 공고가 공백뿐이면 보내지 않는다", async () => {
    const calls: Call[] = [];
    await requestJudgement({ ...draft, comparison: "  \n " }, fakeFetch(200, serverAnswer, calls));

    expect(JSON.parse(String(calls[0].init.body))).not.toHaveProperty("comparison");
  });

  it("서버가 판정을 주면 판정과 안내할 것을 돌려준다", async () => {
    const outcome = await requestJudgement(draft, fakeFetch(200, serverAnswer));

    expect(outcome).toEqual({
      ok: true,
      verdict,
      notes: {
        masked: { phone: 2, email: 1, name: 0 },
        discarded: 1,
        aiFailed: false,
        tooLong: false,
        company: { status: "matched", id: "ganada", name: "가나다전자", by: "chosen" },
      },
    });
  });

  it("문장은 남기고 값만 지운 것은 버린 문장으로 세지 않는다", async () => {
    const outcome = await requestJudgement(
      draft,
      fakeFetch(200, {
        ...serverAnswer,
        dropped: [
          { text: "근무지: 아래 참고", reason: "value-not-in-text", field: "sido" },
          { text: "근무지: 아래 참고", reason: "value-not-in-text", field: "sigungu" },
        ],
      }),
    );

    expect(outcome.ok && outcome.notes.discarded).toBe(0);
  });

  it("AI가 읽지 못한 판정도 그대로 돌려주고 그 사실을 알린다", async () => {
    const failed: Verdict = { ...verdict, code: "NO_EVIDENCE", evidence: [], reason: "AI가 공고를 읽지 못했습니다." };
    const outcome = await requestJudgement(
      draft,
      fakeFetch(200, { ...serverAnswer, verdict: failed, dropped: [], aiFailed: true }),
    );

    expect(outcome.ok && outcome.verdict.code).toBe("NO_EVIDENCE");
    expect(outcome.ok && outcome.notes.aiFailed).toBe(true);
  });

  it("서버가 안내문과 함께 거절하면 그 안내문을 돌려준다", async () => {
    const message = "이 조건은 아직 준비 중입니다. 지금은 '신입 지원 가능'과 '실제 근무지'를 볼 수 있습니다.";
    const outcome = await requestJudgement({ ...draft, condition: "pay" }, fakeFetch(422, { message }));

    expect(outcome).toEqual({ ok: false, message });
  });

  it("서버가 안내문 없이 실패하면 다시 시도하라고 알린다", async () => {
    const outcome = await requestJudgement(draft, fakeFetch(500, "Internal Server Error"));

    expect(outcome).toEqual({ ok: false, message: "판정하지 못했어요. 잠시 뒤 다시 시도해 주세요." });
  });

  it("요청을 보내지 못하면 인터넷 연결을 확인하라고 알린다", async () => {
    const outcome = await requestJudgement(draft, async () => {
      throw new TypeError("Failed to fetch");
    });

    expect(outcome).toEqual({
      ok: false,
      message: "판정 요청을 보내지 못했어요. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.",
    });
  });

  it.each([
    ["JSON이 아닌 답", "<html>오류</html>"],
    ["판정이 빠진 답", { masked: serverAnswer.masked, dropped: [], aiFailed: false, tooLong: false }],
    ["판정 코드가 네 가지 밖인 답", { ...serverAnswer, verdict: { ...verdict, code: "GOOD_COMPANY" } }],
    ["조건이 네 가지 밖인 답", { ...serverAnswer, verdict: { ...verdict, condition: "score" } }],
    ["근거가 목록이 아닌 답", { ...serverAnswer, verdict: { ...verdict, evidence: "없음" } }],
    ["근거에 출처가 없는 답", { ...serverAnswer, verdict: { ...verdict, evidence: [{ kind: "posting", text: "문장" }] } }],
    ["질문이 글자가 아닌 답", { ...serverAnswer, verdict: { ...verdict, questions: [1, 2] } }],
    ["첫 줄이 글자가 아닌 답", { ...serverAnswer, verdict: { ...verdict, headline: 3 } }],
  ])("%s은 판정으로 받지 않는다", async (_name, body) => {
    const outcome = await requestJudgement(draft, fakeFetch(200, body));

    expect(outcome).toEqual({ ok: false, message: "판정 결과를 읽지 못했어요. 잠시 뒤 다시 시도해 주세요." });
  });

  it("판정에 첫 줄이 있으면 그대로 돌려준다", async () => {
    const withHeadline: Verdict = { ...verdict, headline: "경력 3년 이상 필수" };
    const outcome = await requestJudgement(draft, fakeFetch(200, { ...serverAnswer, verdict: withHeadline }));

    expect(outcome).toMatchObject({ ok: true, verdict: withHeadline });
  });

  it("가린 개수나 버린 목록이 빠진 답은 0으로 본다", async () => {
    const outcome = await requestJudgement(draft, fakeFetch(200, { verdict }));

    expect(outcome).toEqual({
      ok: true,
      verdict,
      notes: {
        masked: { phone: 0, email: 0, name: 0 },
        discarded: 0,
        aiFailed: false,
        tooLong: false,
        company: { status: "none" },
      },
    });
  });
});

// 회사 이름은 지어낸 것이다.
describe("화면에서 판정 요청하기 — 어느 회사와 대조했나", () => {
  async function companyOf(company: unknown) {
    const outcome = await requestJudgement(draft, fakeFetch(200, { ...serverAnswer, company }));
    return outcome.ok ? outcome.notes.company : undefined;
  }

  it("고른 회사와 대조했으면 id와 이름, 고른 것임을 돌려준다", async () => {
    expect(await companyOf({ status: "matched", id: "ganada", name: "가나다전자", by: "chosen" })).toEqual({
      status: "matched",
      id: "ganada",
      name: "가나다전자",
      by: "chosen",
    });
  });

  it("공고에서 찾은 회사 후보를 순서대로 id와 이름으로 돌려준다", async () => {
    const candidates = [
      { id: "ganada", name: "가나다전자" },
      { id: "ramaba", name: "라마바화학" },
    ];
    expect(await companyOf({ status: "candidates", candidates })).toEqual({ status: "candidates", candidates });
  });

  it("후보가 하나뿐이어도 후보로 돌려준다", async () => {
    expect(
      await companyOf({ status: "candidates", candidates: [{ id: "ganada", name: "가나다전자" }] }),
    ).toEqual({ status: "candidates", candidates: [{ id: "ganada", name: "가나다전자" }] });
  });

  it("모양이 틀린 후보는 버리고 맞는 후보만 남긴다", async () => {
    const company = {
      status: "candidates",
      candidates: [
        { id: "ganada", name: "가나다전자" },
        { id: "Ramaba", name: "라마바화학" },
        { id: "ramaba", name: " " },
        { id: "a".repeat(65), name: "긴이름상사" },
        { id: "-sacha", name: "사차산업" },
        { name: "아자차물산" },
        "ramaba",
        { id: "haneul", name: "하늘상사", extra: "버림" },
      ],
    };
    expect(await companyOf(company)).toEqual({
      status: "candidates",
      candidates: [
        { id: "ganada", name: "가나다전자" },
        { id: "haneul", name: "하늘상사" },
      ],
    });
  });

  it("회사를 찾지 못했으면 none이다", async () => {
    expect(await companyOf({ status: "none" })).toEqual({ status: "none" });
  });

  it.each([
    ["회사가 빠진 답", undefined],
    ["회사가 글자인 답", "matched"],
    ["상태를 모르는 답", { status: "guessed", name: "가나다전자" }],
    ["matched에 이름이 없는 답", { status: "matched", id: "ganada", by: "chosen" }],
    ["matched의 이름이 빈 답", { status: "matched", id: "ganada", name: " ", by: "chosen" }],
    ["matched에 id가 없는 답", { status: "matched", name: "가나다전자", by: "chosen" }],
    ["공고 이름으로 정했다는 옛 답", { status: "matched", id: "ganada", name: "가나다전자", by: "name" }],
    ["예전의 ambiguous 답", { status: "ambiguous", names: ["가나다전자", "라마바화학"] }],
    ["후보가 목록이 아닌 답", { status: "candidates", candidates: { id: "ganada", name: "가나다전자" } }],
    ["후보가 비어 있는 답", { status: "candidates", candidates: [] }],
    ["맞는 후보가 하나도 없는 답", { status: "candidates", candidates: [{ id: "GANADA", name: "가나다전자" }] }],
  ])("%s은 회사를 찾지 못한 것(none)으로 본다", async (_name, company) => {
    expect(await companyOf(company)).toEqual({ status: "none" });
  });
});

describe("가장 마지막 요청만 받기", () => {
  it("마지막으로 시작한 일은 지금 것이다", () => {
    const latest = createLatestOnly();
    const ticket = latest.start();

    expect(latest.isCurrent(ticket)).toBe(true);
  });

  it("새로 시작하면 앞의 일은 지난 일이 된다", () => {
    const latest = createLatestOnly();
    const first = latest.start();
    const second = latest.start();

    expect(latest.isCurrent(first)).toBe(false);
    expect(latest.isCurrent(second)).toBe(true);
  });

  it("그만두면(cancel) 진행 중이던 일은 지난 일이 된다", () => {
    const latest = createLatestOnly();
    const ticket = latest.start();
    latest.cancel();

    expect(latest.isCurrent(ticket)).toBe(false);
  });

  it("그만둔 뒤에 새로 시작한 일은 지금 것이다", () => {
    const latest = createLatestOnly();
    latest.start();
    latest.cancel();
    const ticket = latest.start();

    expect(latest.isCurrent(ticket)).toBe(true);
  });
});

describe("결과 화면에서 다시 받은 답을 쓸지 정하기 (검토에서 찾음)", () => {
  const notes = (change: Partial<JudgeNotes> = {}): JudgeNotes => ({
    masked: { phone: 0, email: 0, name: 0 },
    discarded: 0,
    aiFailed: false,
    tooLong: false,
    company: { status: "none" },
    ...change,
  });
  const verdict: Verdict = {
    condition: "location",
    code: "NO_EVIDENCE",
    reason: "이유",
    evidence: [],
    questions: [],
    aiWritten: [],
  };

  it("판정을 받았으면 그 답을 쓴다 (안내 없음)", () => {
    const outcome: JudgeOutcome = { ok: true, verdict, notes: notes() };

    expect(rejudgeIssue(outcome)).toBeUndefined();
  });

  it("요청이 실패했으면 앞의 판정을 두고 그 안내를 보여 준다", () => {
    expect(rejudgeIssue({ ok: false, message: "판정 요청을 보내지 못했어요." })).toBe("판정 요청을 보내지 못했어요.");
  });

  it("AI가 공고를 다시 읽지 못한 답이면, 앞의 판정을 그 답으로 바꾸지 않고 안내를 보여 준다", () => {
    const outcome: JudgeOutcome = { ok: true, verdict, notes: notes({ aiFailed: true }) };

    expect(rejudgeIssue(outcome)).toBe(
      "AI가 공고를 다시 읽지 못했어요. 앞의 판정을 그대로 두었어요. 잠시 뒤 다시 시도해 주세요.",
    );
  });
});
