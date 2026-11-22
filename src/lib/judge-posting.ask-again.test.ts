import { afterEach, describe, expect, it, vi } from "vitest";
import type { AskModel } from "./ai/client";
import { judgePosting } from "./judge-posting";

const AS_OF = "2026-11-20";

/** 실제 Claude가 세 번에 한 번꼴로 고용형태 줄을 건너뛴 지어낸 공고 (11-22에 잼) */
const POSTING = ["사무보조 채용", "고용형태: 계약직", "복리후생: 정규직과 동일한 복지 제공, 중식 제공"].join("\n");

/** AI가 제목만 '표기없음'으로 옮기고 끝낸 답 (실제 호출에서 나온 모양) */
const TITLE_ONLY = [{ source: "posting", where: "제목", text: "사무보조 채용", value: "표기없음", conversion: "" }];
/** 고용형태 줄을 옮긴 답 */
const FORM = [{ source: "posting", where: "고용형태", text: "고용형태: 계약직", value: "계약직", conversion: "" }];

/** 부를 때마다 다음 답을 돌려주는 가짜 AI. 답이 Error면 던진다. 답이 모자라면 마지막 답을 되풀이한다. */
function askInTurn(...answers: (unknown[] | Error)[]) {
  let turn = 0;
  return vi.fn<AskModel>(async () => {
    const answer = answers[Math.min(turn, answers.length - 1)];
    turn += 1;
    if (answer instanceof Error) throw answer;
    return { candidates: answer };
  });
}

const judgeEmploymentWith = (ask: AskModel, posting = POSTING) =>
  judgePosting({ posting, condition: "employment", asOf: AS_OF }, { ask });

afterEach(() => {
  vi.restoreAllMocks();
});

describe("공고 판정 — 고용형태: AI가 형태 문장을 하나도 옮기지 않았을 때 한 번 더 묻기 (실제 호출에서 찾음. 11-22)", () => {
  it("AI가 제목만 '표기없음'으로 답했는데 글에 '고용형태: 계약직'이 있으면 한 번 더 묻고, 두 번째 답으로 판정한다", async () => {
    const ask = askInTurn(TITLE_ONLY, FORM);

    const { verdict, aiFailed } = await judgeEmploymentWith(ask);

    expect(ask).toHaveBeenCalledTimes(2);
    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.headline).toBe("계약직");
    expect(aiFailed).toBe(false);
  });

  it("AI가 아무것도 옮기지 않았을 때도 한 번 더 묻는다", async () => {
    const ask = askInTurn([], FORM);

    const { verdict } = await judgeEmploymentWith(ask);

    expect(ask).toHaveBeenCalledTimes(2);
    expect(verdict.code).toBe("CONFIRMED");
  });

  it("두 번 모두 같은 글(가린 공고)을 보낸다", async () => {
    const ask = askInTurn(TITLE_ONLY, FORM);

    await judgeEmploymentWith(ask);

    expect(ask.mock.calls[1][0]).toEqual(ask.mock.calls[0][0]);
  });

  it("첫 답에 형태가 있으면 다시 묻지 않는다", async () => {
    const ask = askInTurn(FORM, TITLE_ONLY);

    const { verdict } = await judgeEmploymentWith(ask);

    expect(ask).toHaveBeenCalledTimes(1);
    expect(verdict.code).toBe("CONFIRMED");
  });

  it("두 번째 답에도 형태가 없으면 전과 같이 ④이고, 세 번은 묻지 않는다", async () => {
    const ask = askInTurn(TITLE_ONLY, TITLE_ONLY, FORM);

    const { verdict, aiFailed } = await judgeEmploymentWith(ask);

    expect(ask).toHaveBeenCalledTimes(2);
    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toBe("공고에서 고용형태 표기를 찾지 못했습니다.");
    expect(aiFailed).toBe(false);
  });

  it("두 번째 호출이 실패해도 판정 실패로 만들지 않는다. 첫 답으로 판정한다", async () => {
    const ask = askInTurn(TITLE_ONLY, new Error("AI API에 연결하지 못했습니다."));

    const { verdict, aiFailed, aiError } = await judgeEmploymentWith(ask);

    expect(ask).toHaveBeenCalledTimes(2);
    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toBe("공고에서 고용형태 표기를 찾지 못했습니다.");
    expect(aiFailed).toBe(false);
    expect(aiError).toBeUndefined();
  });

  it("두 번째 답의 문장이 원문에 없으면 받지 않는다 (원문 일치 검사는 그대로다)", async () => {
    const made = [{ source: "posting", where: "고용형태", text: "고용형태: 정규직", value: "정규직", conversion: "" }];
    const ask = askInTurn(TITLE_ONLY, made);

    const { verdict } = await judgeEmploymentWith(ask);

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toBe("공고에서 고용형태 표기를 찾지 못했습니다.");
  });

  it("글에 고용형태를 가리키는 말이 없으면 다시 묻지 않는다", async () => {
    const ask = askInTurn([], FORM);

    const { verdict } = await judgeEmploymentWith(ask, ["사무보조 채용", "근무시간: 주 40시간", "복리후생: 중식 제공"].join("\n"));

    expect(ask).toHaveBeenCalledTimes(1);
    expect(verdict.code).toBe("NO_EVIDENCE");
  });

  it.each(["시간제", "위촉직", "촉탁직", "파트타임", "일용직", "도급", "단 시간 근로"])(
    "글의 형태 말이 그 밖의 형태('%s')여도 다시 묻는다 (#38 검토)",
    async (word) => {
      const line = `고용형태: ${word}`;
      const ask = askInTurn([], [{ source: "posting", where: "고용형태", text: line, value: "기타", conversion: "" }]);

      const { verdict } = await judgeEmploymentWith(ask, ["매장 스태프 채용", line].join("\n"));

      expect(ask).toHaveBeenCalledTimes(2);
      expect(verdict.code).toBe("CONFIRMED");
    },
  );

  it("두 번째 게시본에만 형태 말이 있어도 다시 묻는다", async () => {
    const second = [{ source: "comparison", where: "고용형태", text: "고용형태: 계약직", value: "계약직", conversion: "" }];
    const ask = askInTurn([], second);

    const { verdict } = await judgePosting(
      { posting: "사무보조 채용\n근무시간: 주 40시간", comparison: "사무보조 채용\n고용형태: 계약직", condition: "employment", asOf: AS_OF },
      { ask },
    );

    expect(ask).toHaveBeenCalledTimes(2);
    expect(verdict.code).toBe("CONFIRMED");
  });

  it("첫 호출이 3초 넘게 걸렸으면 다시 묻지 않는다 (화면이 기다리는 시간 안에 답해야 한다)", async () => {
    const ask = askInTurn(TITLE_ONLY, FORM);
    // 첫 호출 앞뒤로 시각을 한 번씩 읽는다.
    vi.spyOn(Date, "now").mockReturnValueOnce(1_000).mockReturnValueOnce(4_500);

    const { verdict } = await judgeEmploymentWith(ask);

    expect(ask).toHaveBeenCalledTimes(1);
    expect(verdict.code).toBe("NO_EVIDENCE");
  });

  it.each(["entry", "location", "pay"] as const)("다른 조건(%s)은 다시 묻지 않는다", async (condition) => {
    const ask = askInTurn([], FORM);

    await judgePosting({ posting: POSTING, condition, asOf: AS_OF }, { ask });

    expect(ask).toHaveBeenCalledTimes(1);
  });

  it("첫 호출이 실패하면 전과 같이 판정 실패다 (다시 묻지 않는다)", async () => {
    const ask = askInTurn(new Error("AI API에 연결하지 못했습니다."), FORM);

    const { aiFailed } = await judgeEmploymentWith(ask);

    expect(ask).toHaveBeenCalledTimes(1);
    expect(aiFailed).toBe(true);
  });
});
