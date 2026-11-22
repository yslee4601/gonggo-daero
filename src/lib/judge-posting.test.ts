import { describe, expect, it, vi } from "vitest";
import type { CompanyFact } from "@/types";
import type { AskModel, AskRequest } from "./ai/client";
import { judgePosting, sidosWrittenIn } from "./judge-posting";

// 공고·연락처·주소는 모두 지어낸 것이다.
const POSTING = [
  "[판교] 회계 담당자(신입)",
  "지원자격: 경력 3년 이상",
  "근무지: 경기 성남시 분당구",
  "연봉 협의",
  "채용담당자 홍길동 대리 (010-0000-0000, hong@example.com)",
  "문의: 인사팀 김철수 매니저 02-000-0000",
].join("\n");

const AS_OF = "2026-11-20";

const HQ: CompanyFact = {
  key: "hq_address",
  value: "경기도 성남시 분당구 ○○로 1",
  level: "official",
  sourceName: "사업보고서",
  sourceUrl: "https://example.com/report",
  asOf: "2026-09-30",
  checkedBy: "예소",
  checkedOn: "2026-11-20",
};

/** 정해진 후보를 돌려주는 가짜 AI. 받은 요청을 기록한다. */
function fakeAsk(candidates: unknown[]) {
  return vi.fn<AskModel>(async () => ({ candidates }));
}

function sentRequest(ask: ReturnType<typeof fakeAsk>): AskRequest {
  return ask.mock.calls[0][0];
}

describe("공고 판정 — 연락처 가리기", () => {
  it("AI에 보내는 글에는 전화번호·이메일·담당자 이름이 없다", async () => {
    const ask = fakeAsk([]);

    const result = await judgePosting(
      { posting: POSTING, comparison: "담당자: 박영희 / 010-0000-0000", condition: "entry", asOf: AS_OF },
      { ask },
    );

    const { user, system } = sentRequest(ask);
    for (const secret of ["010-0000-0000", "02-000-0000", "hong@example.com", "홍길동", "김철수", "박영희"]) {
      expect(user).not.toContain(secret);
      expect(system).not.toContain(secret);
    }
    expect(user).toContain("[전화번호]");
    expect(user).toContain("[이메일]");
    expect(user).toContain("[이름]");
    expect(result.masked).toEqual({ phone: 3, email: 1, name: 3 });
  });
});

describe("공고 판정 — 지어낸 문장 거르기", () => {
  it("AI가 지어낸 문장을 섞어도 근거에는 원문 문장만 남고, 지어낸 문장은 버린 목록에 있다", async () => {
    const ask = fakeAsk([
      { source: "posting", where: "제목", text: "[판교] 회계 담당자(신입)", value: "신입가능" },
      // 지어낸 문장: 원문에 없다
      { source: "posting", where: "지원자격", text: "신입 지원 가능", value: "신입가능" },
      // 한 글자 바꾼 문장
      { source: "posting", where: "지원자격", text: "지원자격: 경력 1년 이상", value: "경력만" },
      { source: "posting", where: "지원자격", text: "지원자격: 경력 3년 이상", value: "경력만" },
    ]);

    const result = await judgePosting({ posting: POSTING, condition: "entry", asOf: AS_OF }, { ask });

    expect(result.verdict.evidence.map((item) => item.text)).toEqual([
      "[판교] 회계 담당자(신입)",
      "지원자격: 경력 3년 이상",
    ]);
    expect(result.dropped).toEqual([
      { text: "신입 지원 가능", reason: "not-in-posting" },
      { text: "지원자격: 경력 1년 이상", reason: "not-in-posting" },
    ]);
    expect(result.aiFailed).toBe(false);
  });

  it("지어낸 문장만 있으면 ④ 근거 부족이다", async () => {
    const ask = fakeAsk([{ source: "posting", where: "지원자격", text: "신입 환영", value: "신입가능" }]);

    const result = await judgePosting({ posting: POSTING, condition: "entry", asOf: AS_OF }, { ask });

    expect(result.verdict.code).toBe("NO_EVIDENCE");
    expect(result.verdict.evidence).toEqual([]);
    expect(result.dropped).toHaveLength(1);
  });

  it("원문에 없는 근무지 값은 지역으로 쓰지 않는다", async () => {
    const ask = fakeAsk([
      // 문장은 원문에 있지만 '수정구'는 문장에 없다
      {
        source: "posting",
        where: "근무지",
        text: "근무지: 경기 성남시 분당구",
        sido: "경기",
        sigungu: "성남시 수정구",
      },
    ]);

    const result = await judgePosting(
      { posting: POSTING, condition: "location", facts: [HQ], asOf: AS_OF },
      { ask },
    );

    expect(result.verdict.code).not.toBe("CONFIRMED");
    expect(result.verdict.evidence.map((item) => item.text)).toContain("근무지: 경기 성남시 분당구");
    expect(result.dropped).toEqual([
      { text: "근무지: 경기 성남시 분당구", reason: "value-not-in-text", field: "sigungu" },
    ]);
  });
});

describe("공고 판정 — 엔진에 넘기기", () => {
  it("제목은 신입, 지원자격은 경력이면 ② 불일치이고 엔진의 질문이 나온다", async () => {
    const ask = fakeAsk([
      { source: "posting", where: "제목", text: "[판교] 회계 담당자(신입)", value: "신입가능" },
      { source: "posting", where: "지원자격", text: "지원자격: 경력 3년 이상", value: "경력만" },
    ]);

    const result = await judgePosting({ posting: POSTING, condition: "entry", asOf: AS_OF }, { ask });

    expect(result.verdict.code).toBe("CONFLICT");
    expect(result.verdict.questions).toEqual([
      "제목은 신입, 지원자격은 경력으로 되어 있는데, 신입도 지원할 수 있나요?",
    ]);
    expect(result.verdict.evidence[0]).toEqual({
      kind: "posting",
      text: "[판교] 회계 담당자(신입)",
      sourceName: "공고 본문(붙여넣은 글)",
      asOf: AS_OF,
    });
  });

  it("두 번째 게시본의 표기는 '두 번째 게시본'이라고 붙여 엔진에 넘긴다", async () => {
    const ask = fakeAsk([
      { source: "posting", where: "지원자격", text: "지원자격: 경력 3년 이상", value: "경력만" },
      { source: "comparison", where: "지원자격", text: "신입 및 경력", value: "신입가능" },
    ]);

    const result = await judgePosting(
      { posting: POSTING, comparison: "지원자격: 신입 및 경력", condition: "entry", asOf: AS_OF },
      { ask },
    );

    expect(result.verdict.code).toBe("CONFLICT");
    expect(result.verdict.questions[0]).toContain("두 번째 게시본 지원자격은 신입");
    expect(result.verdict.evidence[1].sourceName).toBe("두 번째 게시본(붙여넣은 글)");
  });

  it("근무지가 공식 본사 주소와 같은 시·군·구면 ① 확인이다", async () => {
    const ask = fakeAsk([
      {
        source: "posting",
        where: "근무지",
        text: "근무지: 경기 성남시 분당구",
        sido: "경기",
        sigungu: "성남시 분당구",
      },
    ]);

    const result = await judgePosting(
      { posting: POSTING, condition: "location", facts: [HQ], asOf: AS_OF },
      { ask },
    );

    expect(result.verdict.code).toBe("CONFIRMED");
  });

  it("회사 사실을 주지 않으면 빈 목록으로 엔진을 부른다", async () => {
    const ask = fakeAsk([
      { source: "posting", where: "근무지", text: "근무지: 경기 성남시 분당구", sido: "경기", sigungu: "성남시" },
    ]);

    const result = await judgePosting({ posting: POSTING, condition: "location", asOf: AS_OF }, { ask });

    expect(result.verdict.code).toBe("NO_EVIDENCE");
    expect(result.aiFailed).toBe(false);
  });
});

describe("공고 판정 — AI가 실패할 때", () => {
  it.each(["entry", "location", "employment", "pay"] as const)("AI 호출이 실패하면 %s도 ④ 근거 부족이고 AI 실패를 알린다", async (condition) => {
    const ask = vi.fn<AskModel>(async () => {
      throw new Error("AI API 오류: 529 overloaded_error");
    });

    const result = await judgePosting({ posting: POSTING, condition, asOf: AS_OF }, { ask });

    expect(result.aiFailed).toBe(true);
    expect(result.verdict.condition).toBe(condition);
    expect(result.verdict.code).toBe("NO_EVIDENCE");
    expect(result.verdict.reason).toContain("AI가 공고를 읽지 못했습니다");
    expect(result.verdict.reason).toContain("잠시 뒤 다시");
    expect(result.verdict.evidence).toEqual([]);
    expect(result.verdict.questions.length).toBeGreaterThan(0);
    expect(result.dropped).toEqual([]);
  });

  it("AI 실패 까닭을 서버 기록용 aiError에 남기고, 화면 이유는 쉬운 말 그대로다", async () => {
    const ask = vi.fn<AskModel>(async () => {
      throw new Error("AI API 오류: 401 authentication_error");
    });

    const result = await judgePosting({ posting: POSTING, condition: "entry", asOf: AS_OF }, { ask });

    expect(result.aiError).toBe("AI API 오류: 401 authentication_error");
    expect(result.verdict.reason).not.toContain("401");
    expect(result.verdict.reason).toContain("AI가 공고를 읽지 못했습니다");
  });

  it("오류가 아닌 값이 던져지면 정해진 글을 aiError에 남긴다", async () => {
    const ask = vi.fn<AskModel>(async () => {
      throw "문자열을 던짐";
    });

    const result = await judgePosting({ posting: POSTING, condition: "entry", asOf: AS_OF }, { ask });

    expect(result.aiFailed).toBe(true);
    expect(result.aiError).toBe("알 수 없는 오류");
  });

  it("AI가 성공하면 aiError가 없다", async () => {
    const result = await judgePosting(
      { posting: POSTING, condition: "entry", asOf: AS_OF },
      { ask: fakeAsk([]) },
    );

    expect(result).not.toHaveProperty("aiError");
  });

  it("AI 답이 정해진 틀이 아니면 AI 실패로 본다", async () => {
    const ask = vi.fn<AskModel>(async () => ({ sentences: ["신입 가능"] }));

    const result = await judgePosting({ posting: POSTING, condition: "entry", asOf: AS_OF }, { ask });

    expect(result.aiFailed).toBe(true);
    expect(result.verdict.code).toBe("NO_EVIDENCE");
  });

  it("가린 공고와 두 번째 게시본을 합쳐 12,000자를 넘으면 AI를 부르지 않고 너무 길다고 알린다", async () => {
    const ask = fakeAsk([]);

    const result = await judgePosting(
      { posting: "가".repeat(8_000), comparison: "나".repeat(4_001), condition: "entry", asOf: AS_OF },
      { ask },
    );

    expect(ask).not.toHaveBeenCalled();
    expect(result.verdict.code).toBe("NO_EVIDENCE");
    expect(result.verdict.reason).toContain("너무 깁니다");
    expect(result.verdict.reason).toContain("공고 본문만");
    expect(result.verdict.evidence).toEqual([]);
    expect(result.tooLong).toBe(true);
    expect(result.aiFailed).toBe(false);
  });

  it("합쳐서 딱 12,000자면 AI를 부른다", async () => {
    const ask = fakeAsk([]);

    const result = await judgePosting(
      { posting: "가".repeat(8_000), comparison: "나".repeat(4_000), condition: "entry", asOf: AS_OF },
      { ask },
    );

    expect(ask).toHaveBeenCalledTimes(1);
    expect(result.tooLong).toBe(false);
  });

  it("길이는 연락처를 가린 뒤의 글로 잰다", async () => {
    const ask = fakeAsk([]);
    // 가리기 전 11,990 + 1 + 13 = 12,004자, 가린 뒤 11,990 + 1 + 6('[전화번호]') = 11,997자
    const posting = `${"가".repeat(11_990)} 010-0000-0000`;

    const result = await judgePosting({ posting, condition: "entry", asOf: AS_OF }, { ask });

    expect(posting.length).toBeGreaterThan(12_000);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(result.tooLong).toBe(false);
  });

  it("공고 글이 비어 있으면 AI를 부르지 않고 ④ 근거 부족이다", async () => {
    const ask = fakeAsk([]);

    const result = await judgePosting({ posting: "  \n ", condition: "entry", asOf: AS_OF }, { ask });

    expect(ask).not.toHaveBeenCalled();
    expect(result.verdict.code).toBe("NO_EVIDENCE");
    expect(result.aiFailed).toBe(false);
  });
});

describe("공고 판정 — 검토에서 찾은 잘못된 ①", () => {
  const TWO_PLACES = "[화성] 생산관리 신입\n근무지: 경기 성남시 분당구";

  it("AI가 제목의 지역을 지어내 값이 지워지면 다른 문장으로 ①을 내지 않고 ④로 둔다", async () => {
    const ask = fakeAsk([
      // 제목 문장은 원문에 있지만 '경기'·'화성시'는 이 문장에 적혀 있지 않다
      { source: "posting", where: "제목", text: "[화성] 생산관리 신입", sido: "경기", sigungu: "화성시", vague: "" },
      { source: "posting", where: "근무지", text: "근무지: 경기 성남시 분당구", sido: "경기", sigungu: "성남시 분당구", vague: "" },
    ]);

    const result = await judgePosting(
      { posting: TWO_PLACES, condition: "location", facts: [HQ], asOf: AS_OF },
      { ask },
    );

    expect(result.verdict.code).toBe("NO_EVIDENCE");
    expect(result.verdict.reason).toContain("근무지 문장 가운데 AI가 지역을 읽어 내지 못한 것이 있어");
    expect(result.verdict.questions).toEqual(["실제로 일하는 곳은 어디인가요?"]);
    expect(result.verdict.evidence.map((item) => item.text)).toEqual([
      "[화성] 생산관리 신입",
      "근무지: 경기 성남시 분당구",
    ]);
    expect(result.verdict.evidence.every((item) => item.kind === "posting")).toBe(true);
    expect(result.aiFailed).toBe(false);
    expect(result.dropped.map((item) => item.field)).toEqual(["sido", "sigungu"]);
  });

  it("값이 모두 문장에 있으면 그대로 엔진이 판정한다", async () => {
    const ask = fakeAsk([
      { source: "posting", where: "근무지", text: "근무지: 경기 성남시 분당구", sido: "경기", sigungu: "성남시 분당구", vague: "" },
    ]);

    const result = await judgePosting(
      { posting: TWO_PLACES, condition: "location", facts: [HQ], asOf: AS_OF },
      { ask },
    );

    expect(result.verdict.code).toBe("CONFIRMED");
  });
});

describe("공고 판정 — 신입 지원 가능은 제목과 지원자격만 본다", () => {
  it("본문의 '팀장급 경력' 문장을 AI가 뽑아도 쓰지 않아 ① 확인이다", async () => {
    const posting = "회계 신입 채용\n지원자격: 신입 가능\n※ 팀장급(경력 10년 이상) 1명 함께 채용";
    const ask = fakeAsk([
      { source: "posting", where: "제목", text: "회계 신입 채용", value: "신입가능" },
      { source: "posting", where: "지원자격", text: "지원자격: 신입 가능", value: "신입가능" },
      { source: "posting", where: "본문", text: "※ 팀장급(경력 10년 이상) 1명 함께 채용", value: "경력만" },
    ]);

    const result = await judgePosting({ posting, condition: "entry", asOf: AS_OF }, { ask });

    expect(result.verdict.code).toBe("CONFIRMED");
    expect(result.verdict.evidence.map((item) => item.text)).not.toContain(
      "※ 팀장급(경력 10년 이상) 1명 함께 채용",
    );
    expect(result.dropped).toEqual([
      { text: "※ 팀장급(경력 10년 이상) 1명 함께 채용", reason: "bad-value" },
    ]);
  });
});

describe("공고 판정 — 지역을 비워 둔 근무지 문장", () => {
  const TWO_PLACES = "[화성] 생산관리 신입\n근무지: 경기 성남시 분당구";
  const EMPTY = { sido: "", sigungu: "", vague: "" };

  it("제목의 지역을 AI가 비워 두면 다른 문장으로 ①을 내지 않고 ④로 둔다", async () => {
    const ask = fakeAsk([
      { source: "posting", where: "제목", text: "[화성] 생산관리 신입", ...EMPTY },
      { source: "posting", where: "근무지", text: "근무지: 경기 성남시 분당구", sido: "경기", sigungu: "성남시 분당구", vague: "" },
    ]);

    const result = await judgePosting(
      { posting: TWO_PLACES, condition: "location", facts: [HQ], asOf: AS_OF },
      { ask },
    );

    expect(result.verdict.code).toBe("NO_EVIDENCE");
    expect(result.verdict.reason).toBe(
      "근무지 문장 가운데 AI가 지역을 읽어 내지 못한 것이 있어 판정하지 않았습니다. 아래 문장을 직접 확인해 주세요.",
    );
    expect(result.verdict.evidence.map((item) => item.text)).toEqual([
      "[화성] 생산관리 신입",
      "근무지: 경기 성남시 분당구",
    ]);
    expect(result.dropped).toEqual([]);
    expect(result.aiFailed).toBe(false);
  });

  it("성남 문장은 바르게 읽고 부산 문장은 비워 두면 ④로 둔다", async () => {
    const posting = "근무지: 경기 성남시 분당구\n2공장: 부산 강서구";
    const ask = fakeAsk([
      { source: "posting", where: "근무지", text: "근무지: 경기 성남시 분당구", sido: "경기", sigungu: "성남시 분당구", vague: "" },
      { source: "posting", where: "본문", text: "2공장: 부산 강서구", ...EMPTY },
    ]);

    const result = await judgePosting(
      { posting, condition: "location", facts: [HQ], asOf: AS_OF },
      { ask },
    );

    expect(result.verdict.code).toBe("NO_EVIDENCE");
    expect(result.verdict.evidence).toHaveLength(2);
  });

  it("모든 근무지 문장에 읽은 값이 있으면 엔진이 판정한다", async () => {
    const ask = fakeAsk([
      { source: "posting", where: "제목", text: "[화성] 생산관리 신입", sido: "", sigungu: "화성", vague: "" },
      { source: "posting", where: "근무지", text: "근무지: 경기 성남시 분당구", sido: "경기", sigungu: "성남시 분당구", vague: "" },
    ]);

    const result = await judgePosting(
      { posting: TWO_PLACES, condition: "location", facts: [HQ], asOf: AS_OF },
      { ask },
    );

    // 엔진이 받았다는 뜻: 이 함수가 만든 ④ 이유가 아니다
    expect(result.verdict.reason).not.toContain("판정하지 않았습니다");
  });
});

describe("공고 판정 — 지역과 본사·협의를 한 문장에 적은 경우", () => {
  const SITE_HAEUNDAE: CompanyFact = { ...HQ, key: "site_address", value: "부산광역시 해운대구 ○○로 2" };
  const SITE_BUNDANG: CompanyFact = { ...HQ, key: "site_address", value: "경기도 성남시 분당구 ○○로 3" };
  const HQ_SENTENCE = "근무지: 부산 해운대구 본사";

  function hqAsk() {
    return fakeAsk([
      { source: "posting", where: "근무지", text: HQ_SENTENCE, sido: "부산", sigungu: "해운대구", vague: "본사" },
    ]);
  }

  it("'부산 해운대구 본사'인데 공식 본사가 성남 분당이면 ② 불일치다", async () => {
    const result = await judgePosting(
      { posting: HQ_SENTENCE, condition: "location", facts: [HQ, SITE_HAEUNDAE], asOf: AS_OF },
      { ask: hqAsk() },
    );

    expect(result.verdict.code).toBe("CONFLICT");
  });

  it("같은 문장인데 공식 본사 주소가 없으면 ④ 근거 부족이다", async () => {
    const result = await judgePosting(
      { posting: HQ_SENTENCE, condition: "location", facts: [SITE_HAEUNDAE], asOf: AS_OF },
      { ask: hqAsk() },
    );

    expect(result.verdict.code).toBe("NO_EVIDENCE");
  });

  it("'성남시 분당구, 실제 근무 지역은 협의'면 ④ 근거 부족이다", async () => {
    const text = "근무지: 경기 성남시 분당구, 실제 근무 지역은 협의";
    const ask = fakeAsk([
      { source: "posting", where: "근무지", text, sido: "경기", sigungu: "성남시 분당구", vague: "협의" },
    ]);

    const result = await judgePosting(
      { posting: text, condition: "location", facts: [SITE_BUNDANG], asOf: AS_OF },
      { ask },
    );

    expect(result.verdict.code).toBe("NO_EVIDENCE");
  });

  it("한 문장을 둘로 나눠도 근거에는 그 문장이 한 번만 나온다", async () => {
    const result = await judgePosting(
      { posting: HQ_SENTENCE, condition: "location", facts: [HQ, SITE_HAEUNDAE], asOf: AS_OF },
      { ask: hqAsk() },
    );

    const postingTexts = result.verdict.evidence.filter((item) => item.text === HQ_SENTENCE);
    expect(postingTexts).toHaveLength(1);
  });
});

describe("공고 판정 — 이름 칸 라벨", () => {
  it.each(["담당자명: 홍길동", "담당자 성명: 홍길동"])("'%s'의 이름은 AI에 가지 않는다", async (line) => {
    const ask = fakeAsk([]);

    const result = await judgePosting(
      { posting: `회계 신입 채용\n${line}`, condition: "entry", asOf: AS_OF },
      { ask },
    );

    expect(sentRequest(ask).user).not.toContain("홍길동");
    expect(result.masked.name).toBe(1);
  });
});

describe("공고 판정 — 불일치가 '지역을 못 읽음'보다 먼저다", () => {
  const EMPTY = { sido: "", sigungu: "", vague: "" };

  it("같은 모집단위의 두 지역이 다르면 지역을 못 읽은 제목이 있어도 ② 불일치다", async () => {
    const posting = "[채용] 영업관리\n모집단위: 영업관리\n근무지: 서울 강남구\n모집단위: 영업관리\n2근무지: 부산 해운대구";
    const ask = fakeAsk([
      { source: "posting", where: "제목", text: "[채용] 영업관리", ...EMPTY },
      { source: "posting", where: "근무지", text: "근무지: 서울 강남구", sido: "서울", sigungu: "강남구", vague: "" },
      { source: "posting", where: "본문", text: "2근무지: 부산 해운대구", sido: "부산", sigungu: "해운대구", vague: "" },
    ]);

    const result = await judgePosting(
      { posting, condition: "location", facts: [HQ], asOf: AS_OF },
      { ask },
    );

    expect(result.verdict.code).toBe("CONFLICT");
  });

  it("읽은 문장 하나와 지역을 못 읽은 문장 하나면 여전히 ④다", async () => {
    const posting = "근무지: 경기 성남시 분당구\n[채용] 영업관리";
    const ask = fakeAsk([
      { source: "posting", where: "근무지", text: "근무지: 경기 성남시 분당구", sido: "경기", sigungu: "성남시 분당구", vague: "" },
      { source: "posting", where: "제목", text: "[채용] 영업관리", ...EMPTY },
    ]);

    const result = await judgePosting(
      { posting, condition: "location", facts: [HQ], asOf: AS_OF },
      { ask },
    );

    expect(result.verdict.code).toBe("NO_EVIDENCE");
    expect(result.verdict.reason).toContain("근무지 문장 가운데 AI가 지역을 읽어 내지 못한 것이 있어");
  });
});

describe("공고 판정 — 한 문장에 근무지를 여러 곳 적은 경우 (실제 AI 호출에서 찾음)", () => {
  // AI는 '인천, 부산'처럼 여러 곳을 적은 문장 하나를 지역마다 나눠 답하기도 한다.
  // 그대로 엔진에 넘기면 한 문장 안의 지역끼리 '서로 다르다'고 보아 틀린 ②가 나온다.
  const LIST_POSTING = ["체험형인턴 채용", "근무지", "인천,부산,강원"].join("\n");
  const listCandidate = (sido: string, vague = "") => ({
    source: "posting",
    where: "근무지",
    text: "인천,부산,강원",
    sido,
    sigungu: "",
    vague,
  });

  it("한 문장에 지역이 여러 곳이면 ② 불일치가 아니라 ④ 근거 부족이다", async () => {
    const ask = fakeAsk([listCandidate("인천"), listCandidate("부산"), listCandidate("강원")]);

    const { verdict } = await judgePosting(
      { posting: LIST_POSTING, condition: "location", asOf: AS_OF },
      { ask },
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toBe(
      "공고의 근무지 문장 하나에 지역이 여러 곳 적혀 있습니다(인천, 부산, 강원). 이 가운데 어디에서 일하게 되는지는 공고만으로 알 수 없습니다.",
    );
  });

  it("적힌 곳을 모두 넣어 어디에서 일하는지 묻는다", async () => {
    const ask = fakeAsk([listCandidate("인천"), listCandidate("부산"), listCandidate("강원")]);

    const { verdict } = await judgePosting(
      { posting: LIST_POSTING, condition: "location", asOf: AS_OF },
      { ask },
    );

    expect(verdict.questions).toEqual([
      "근무지가 인천, 부산, 강원으로 적혀 있는데, 제가 지원하는 자리는 어디에서 일하게 되나요?",
      "제가 지원하는 직무는 근무지를 선택할 수 있나요, 아니면 합격 후 배정되나요?",
    ]);
  });

  it("근거에는 그 문장이 한 번만 나온다", async () => {
    const ask = fakeAsk([listCandidate("인천"), listCandidate("부산"), listCandidate("강원")]);

    const { verdict } = await judgePosting(
      { posting: LIST_POSTING, condition: "location", asOf: AS_OF },
      { ask },
    );

    expect(verdict.evidence.map((item) => item.text)).toEqual(["인천,부산,강원"]);
  });

  it("공식 주소가 있어도 어느 곳인지 알 수 없으므로 ④다", async () => {
    const ask = fakeAsk([listCandidate("인천"), listCandidate("부산"), listCandidate("강원")]);

    const { verdict } = await judgePosting(
      { posting: LIST_POSTING, condition: "location", facts: [HQ], asOf: AS_OF },
      { ask },
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
  });

  it("'서울 또는 부산, 근무 지역은 협의'도 ② 불일치가 아니라 ④다 (기준 문서 4-2 B)", async () => {
    const text = "근무지: 서울 또는 부산 (근무 지역은 협의 후 결정)";
    const candidate = (sido: string) => ({ source: "posting", where: "근무지", text, sido, sigungu: "", vague: "협의" });
    const ask = fakeAsk([candidate("서울"), candidate("부산")]);

    const { verdict } = await judgePosting(
      { posting: ["영업 담당 채용", text].join("\n"), condition: "location", asOf: AS_OF },
      { ask },
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.questions).toEqual([
      "근무지가 서울, 부산으로 적혀 있는데, 제가 지원하는 자리는 어디에서 일하게 되나요?",
      "제가 지원하는 직무는 근무지를 선택할 수 있나요, 아니면 합격 후 배정되나요?",
    ]);
  });

  it("같은 문장에서 같은 지역을 두 번 답한 것은 여러 곳으로 보지 않는다", async () => {
    const text = "근무지: 경기 성남시 분당구";
    const candidate = { source: "posting", where: "근무지", text, sido: "경기", sigungu: "성남시 분당구", vague: "" };
    const ask = fakeAsk([candidate, candidate]);

    const { verdict } = await judgePosting(
      { posting: POSTING, condition: "location", facts: [HQ], asOf: AS_OF },
      { ask },
    );

    expect(verdict.code).toBe("CONFIRMED");
  });

  it("시·도만 적은 답과 시·군·구까지 적은 답이 같은 곳이면 여러 곳으로 보지 않는다", async () => {
    const text = "근무지: 경기 성남시 분당구";
    const ask = fakeAsk([
      { source: "posting", where: "근무지", text, sido: "경기", sigungu: "", vague: "" },
      { source: "posting", where: "근무지", text, sido: "경기", sigungu: "성남시 분당구", vague: "" },
    ]);

    const { verdict } = await judgePosting(
      { posting: POSTING, condition: "location", facts: [HQ], asOf: AS_OF },
      { ask },
    );

    expect(verdict.code).toBe("CONFIRMED");
  });

  it("서로 다른 문장에 다른 지역이 적혀 있으면 지금처럼 ② 불일치다", async () => {
    const posting = ["[경기 화성시] 품질관리 담당", "근무지: 경기 성남시 분당구"].join("\n");
    const ask = fakeAsk([
      { source: "posting", where: "제목", text: "[경기 화성시] 품질관리 담당", sido: "경기", sigungu: "화성시", vague: "" },
      { source: "posting", where: "근무지", text: "근무지: 경기 성남시 분당구", sido: "경기", sigungu: "성남시 분당구", vague: "" },
    ]);

    const { verdict } = await judgePosting({ posting, condition: "location", asOf: AS_OF }, { ask });

    expect(verdict.code).toBe("CONFLICT");
  });

  it("두 게시본에 같은 글이 있고 지역만 다르게 읽혔으면 한 문장으로 묶지 않고, 불일치로도 확정하지 않는다", async () => {
    // 기준 공고와 비교 공고는 다른 출처다. 같은 글이어도 한 문장(목록)으로 묶지 않는다.
    // (시·도 이름이 둘 적힌 글은 문장 하나만으로 '여러 곳'이 되므로, 여기서는 시·도가 하나인 글을 쓴다.)
    // 두 글 모두에 성남시와 화성시가 적혀 있으므로 AI가 한 곳씩만 읽은 것이다. ②가 아니라 ④다 (11-21 통화).
    const text = "근무지: 경기 성남시 또는 화성시";
    const ask = fakeAsk([
      { source: "posting", where: "근무지", text, sido: "경기", sigungu: "성남시", vague: "" },
      { source: "comparison", where: "근무지", text, sido: "경기", sigungu: "화성시", vague: "" },
    ]);

    const { verdict } = await judgePosting(
      { posting: text, comparison: text, condition: "location", asOf: AS_OF },
      { ask },
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).not.toContain("문장 하나에");
    expect(verdict.reason).toContain("다른 문장의 지역(화성시)도 함께 적혀 있습니다");
  });
});

describe("공고 판정 — 고용형태·전환", () => {
  // 지어낸 공고 글
  const JOB = [
    "회계 담당자 채용",
    "고용형태: 계약직(정규직 전환 가능)",
    "복리후생: 4대 보험",
  ].join("\n");
  const candidate = (where: string, text: string, value: string, conversion = "") => ({
    source: "posting",
    where,
    text,
    value,
    conversion,
  });

  it("AI가 지어낸 문장을 섞어도 근거에는 원문 문장만 남는다", async () => {
    const ask = fakeAsk([
      candidate("고용형태", "고용형태: 계약직(정규직 전환 가능)", "계약직", "기준없음"),
      // 지어낸 문장: 원문에 없다
      candidate("제목", "회계 담당자 정규직 채용", "정규직"),
    ]);

    const result = await judgePosting({ posting: JOB, condition: "employment", asOf: AS_OF }, { ask });

    expect(result.verdict.evidence.map((item) => item.text)).toEqual(["고용형태: 계약직(정규직 전환 가능)"]);
    expect(result.dropped).toEqual([{ text: "회계 담당자 정규직 채용", reason: "not-in-posting" }]);
    expect(sentRequest(ask).user).toContain("위 글에서 고용형태와 정규직 전환 문장을 찾아 주세요.");
  });

  it("'계약직(정규직 전환 가능)'이면 형태는 ① 확인이고 전환 기준을 묻는다", async () => {
    const ask = fakeAsk([candidate("고용형태", "고용형태: 계약직(정규직 전환 가능)", "계약직", "기준없음")]);

    const { verdict } = await judgePosting({ posting: JOB, condition: "employment", asOf: AS_OF }, { ask });

    expect(verdict.condition).toBe("employment");
    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.reason).toContain("전환 기준은 공고에 적혀 있지 않습니다(근거 부족)");
    expect(verdict.questions).toEqual([
      "정규직 전환은 어떤 기준으로 정해지나요?",
      "전환 여부는 언제, 어떤 절차로 정해지나요?",
    ]);
  });

  it("AI가 '정규직 전환 가능'만 있는 문장을 정규직이라고 답하면 그 답을 쓰지 않는다", async () => {
    const ask = fakeAsk([candidate("고용형태", "고용형태: 계약직(정규직 전환 가능)", "정규직", "기준없음")]);

    const result = await judgePosting({ posting: JOB, condition: "employment", asOf: AS_OF }, { ask });

    expect(result.verdict.code).toBe("NO_EVIDENCE");
    expect(result.verdict.evidence).toEqual([]);
    expect(result.dropped).toEqual([
      { text: "고용형태: 계약직(정규직 전환 가능)", reason: "value-not-in-text", field: "value" },
    ]);
  });

  it("고용형태 칸의 '무기계약직,비정규직'을 AI가 두 후보로 나눠 답하면, 제목의 '기간제'와 어긋난다고 하지 않고 ④다 (실제 공고에서 ②가 나오던 모양)", async () => {
    const title = "기능직(총무·비서) 및 기간제근로자 채용공고";
    const posting = [title, "고용형태", "무기계약직,비정규직"].join("\n");
    const ask = fakeAsk([
      candidate("제목", title, "계약직"),
      candidate("고용형태", "무기계약직,비정규직", "기타"),
      candidate("고용형태", "무기계약직,비정규직", "비정규직"),
    ]);

    const { verdict } = await judgePosting({ posting, condition: "employment", asOf: AS_OF }, { ask });

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toContain("한 문장에 고용형태가 여러 가지 적혀 있습니다(무기계약직, 비정규직)");
  });

  it("고용형태 칸은 '무기계약직', 제목은 '비정규직'이면 ② 불일치이고 '무기계약직'을 적힌 말 그대로 보여 준다 (11-21 두 사람이 정함)", async () => {
    const title = "비정규직 직원(시설관리) 채용 공고";
    const posting = [title, "고용형태", "무기계약직"].join("\n");
    const ask = fakeAsk([candidate("제목", title, "비정규직"), candidate("고용형태", "무기계약직", "무기계약직")]);

    const { verdict, dropped } = await judgePosting({ posting, condition: "employment", asOf: AS_OF }, { ask });

    expect(verdict.code).toBe("CONFLICT");
    expect(verdict.reason).toContain("제목은 '비정규직', 고용형태는 '무기계약직'입니다.");
    expect(verdict.questions).toEqual(["제목은 비정규직, 고용형태는 무기계약직으로 되어 있는데, 실제 고용형태는 무엇인가요?"]);
    expect(verdict.evidence.map((item) => item.text)).toEqual([title, "무기계약직"]);
    expect(dropped).toEqual([]);
  });

  it("AI가 '무기계약직'을 기타라고 답해도 ②가 나온다 (코드가 문장에 적힌 말로 읽는다)", async () => {
    const title = "비정규직 직원(시설관리) 채용 공고";
    const posting = [title, "고용형태", "무기계약직"].join("\n");
    const ask = fakeAsk([candidate("제목", title, "비정규직"), candidate("고용형태", "무기계약직", "기타")]);

    const { verdict } = await judgePosting({ posting, condition: "employment", asOf: AS_OF }, { ask });

    expect(verdict.code).toBe("CONFLICT");
    expect(verdict.reason).not.toContain("그 밖의 형태");
  });

  it("제목 '공무직(무기계약직)'을 AI가 기타와 무기계약직으로 나눠 답해도, 이유에 같은 말을 두 번 적지 않는다 (실제 AI 호출에서 찾음)", async () => {
    const title = "공무직(무기계약직) 채용 공고";
    const posting = [title, "고용형태: 무기계약직"].join("\n");
    const ask = fakeAsk([
      candidate("제목", title, "기타"),
      candidate("제목", title, "무기계약직"),
      candidate("고용형태", "고용형태: 무기계약직", "무기계약직"),
    ]);

    const { verdict } = await judgePosting({ posting, condition: "employment", asOf: AS_OF }, { ask });

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.reason).toMatch(/^제목은 '무기계약직', 고용형태는 '무기계약직'입니다\. 고용형태는 무기계약직입니다\./);
    expect(verdict.evidence.map((item) => item.text)).toEqual([title, "고용형태: 무기계약직"]);
  });

  it.each([
    ["파견", "프리랜서", "CONFLICT"],
    ["파견", "파견직", "CONFIRMED"],
    ["알바", "아르바이트", "CONFIRMED"],
  ])("두 게시본의 기타 표기가 %s와 %s일 때 원문을 비교한다", async (first, second, code) => {
    const ask = fakeAsk([candidate("고용형태", first, "기타"),
      { ...candidate("고용형태", second, "기타"), source: "comparison" }]);
    const { verdict } = await judgePosting({
      posting: "고용형태: " + first, comparison: "고용형태: " + second, condition: "employment", asOf: AS_OF,
    }, { ask });
    expect(verdict.code).toBe(code);
    if (code === "CONFLICT") {
      expect(verdict.questions[0]).toContain(first);
      expect(verdict.questions[0]).toContain(second);
      expect(verdict.reason).toContain(second);
    }
  });

  it.each([
    ["고용형태: 파견 (파견업체 소속)", true],
    ["고용형태: 파견 (6개월)", true],
    ["고용형태: 파견 (아님)", false],
    ["고용형태: 파견 (또는 프리랜서)", false],
  ])("기타 표기에 소속이나 기간만 덧붙인 경우에만 단일 형태로 비교한다 (%s)", async (posting, conflict) => {
    const ask = fakeAsk([candidate("고용형태", "파견", "기타"),
      { ...candidate("고용형태", "프리랜서", "기타"), source: "comparison" }]);
    const { verdict } = await judgePosting({ posting, comparison: "고용형태: 프리랜서", condition: "employment", asOf: AS_OF }, { ask });
    expect(verdict.code === "CONFLICT").toBe(conflict);
    if (conflict) expect(verdict.questions[0]).toContain("파견");
  });

  it("한 모집단위의 전환 안내를 다른 모집단위에 적용하지 않는다", async () => {
    const form = "고용형태: 계약직";
    const conversion = "정규직 전환 해당없음";
    const posting = ["모집분야: 영업", form, "모집분야: 개발", form, conversion].join("\n");
    const ask = fakeAsk([candidate("고용형태", form, "계약직"), candidate("본문", conversion, "표기없음", "기준없음")]);
    const { verdict } = await judgePosting({ posting, condition: "employment", asOf: AS_OF }, { ask });
    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.headline).toBe("계약직 · 지원할 모집단위의 전환 여부를 확인해야 해요");
    expect(verdict.questions).toContain("제가 지원하는 모집단위에서 정규직으로 전환할 수 있나요?");
    expect(verdict.evidence.map((item) => item.text)).not.toContain(conversion);
  });

  it("서로 다른 두 모집단위에 반복된 정규직 문장을 공통 표기로 간주하지 않는다", async () => {
    const regular = "고용형태: 정규직";
    const contract = "고용형태: 계약직";
    const posting = ["[영업]", regular, "[개발]", contract, "[디자인]", regular].join("\n");
    const ask = fakeAsk([candidate("고용형태", regular, "정규직"), candidate("고용형태", contract, "계약직")]);
    const { verdict } = await judgePosting({ posting, condition: "employment", asOf: AS_OF }, { ask });
    expect(verdict.code).toBe("NO_EVIDENCE");
  });

  it("모집분야마다 고용형태가 다르게 적힌 공고는 ②가 아니라 ④이고, 지원할 모집단위의 형태를 묻는다 (검토에서 찾음)", async () => {
    // 모집단위 원칙(기준 문서 4-2): ②는 같은 모집단위의 표기끼리 어긋날 때만 낸다.
    const posting = ["2026년 하반기 직원 채용", "모집분야: 영업", "고용형태: 정규직", "모집분야: 개발", "고용형태: 계약직"].join("\n");
    const ask = fakeAsk([
      candidate("고용형태", "고용형태: 정규직", "정규직"),
      candidate("고용형태", "고용형태: 계약직", "계약직"),
    ]);

    const { verdict } = await judgePosting({ posting, condition: "employment", asOf: AS_OF }, { ask });

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toBe(
      "고용형태가 모집단위마다 다르게 적혀 있습니다. 어느 형태가 지원할 모집단위에 적용되는지 공고만으로 확인할 수 없습니다.",
    );
    expect(verdict.questions).toEqual(["제가 지원하는 모집단위의 고용형태는 무엇인가요?"]);
    expect(verdict.evidence.map((item) => item.text)).toEqual(["고용형태: 정규직", "고용형태: 계약직"]);
    // 첫 줄(E5): 근무지의 '지원할 모집단위의 근무지를 확인해야 해요'와 같은 모양
    expect(verdict.headline).toBe("지원할 모집단위의 고용형태를 확인해야 해요");
  });

  it("제목은 '정규직'이고 모집분야마다 형태가 다르면, 제목이 어느 모집단위의 것인지 알 수 없어 ④다", async () => {
    const title = "정규직 직원 채용 공고";
    const posting = [title, "모집분야: 영업", "고용형태: 정규직", "모집분야: 개발", "고용형태: 계약직"].join("\n");
    const ask = fakeAsk([
      candidate("제목", title, "정규직"),
      candidate("고용형태", "고용형태: 정규직", "정규직"),
      candidate("고용형태", "고용형태: 계약직", "계약직"),
    ]);

    const { verdict } = await judgePosting({ posting, condition: "employment", asOf: AS_OF }, { ask });

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.questions).toEqual(["제가 지원하는 모집단위의 고용형태는 무엇인가요?"]);
  });

  it("모집단위끼리는 형태가 같고 제목만 모두와 다르면 ④가 아니라 ②다 (검토에서 찾음)", async () => {
    const title = "정규직 직원 채용 공고";
    const posting = [title, "모집분야: 영업", "고용형태: 계약직(1년)", "모집분야: 개발", "고용형태: 계약직(6개월)"].join("\n");
    const ask = fakeAsk([
      candidate("제목", title, "정규직"),
      candidate("고용형태", "고용형태: 계약직(1년)", "계약직"),
      candidate("고용형태", "고용형태: 계약직(6개월)", "계약직"),
    ]);

    const { verdict } = await judgePosting({ posting, condition: "employment", asOf: AS_OF }, { ask });

    expect(verdict.code).toBe("CONFLICT");
    expect(verdict.reason).toContain("제목은 '정규직'");
    expect(verdict.reason).toContain("공고 안에서 고용형태가 서로 다르게 적혀 있습니다.");
  });

  it("모집단위가 '인턴'과 '계약직'으로 서로 맞고 제목만 '정규직'이어도 ②다", async () => {
    const title = "정규직 직원 채용 공고";
    const posting = [title, "모집분야: 영업", "고용형태: 인턴", "모집분야: 개발", "고용형태: 계약직"].join("\n");
    const ask = fakeAsk([
      candidate("제목", title, "정규직"),
      candidate("고용형태", "고용형태: 인턴", "인턴"),
      candidate("고용형태", "고용형태: 계약직", "계약직"),
    ]);

    const { verdict } = await judgePosting({ posting, condition: "employment", asOf: AS_OF }, { ask });

    expect(verdict.code).toBe("CONFLICT");
  });

  it("모집분야마다 '인턴'과 '계약직'으로 다르게 적힌 공고는 '같은 자리의 표기'라는 ①이 아니라 ④다 (검토에서 찾음)", async () => {
    // 한 공고의 인턴과 계약직은 같은 자리를 설명하는 표기로 보지만, 이름이 붙은 모집단위가 다르면 같은 자리가 아니다.
    const posting = ["직원 채용 공고", "모집분야: 개발", "고용형태: 인턴", "모집분야: 영업", "고용형태: 계약직"].join("\n");
    const ask = fakeAsk([
      candidate("고용형태", "고용형태: 인턴", "인턴"),
      candidate("고용형태", "고용형태: 계약직", "계약직"),
    ]);

    const { verdict } = await judgePosting({ posting, condition: "employment", asOf: AS_OF }, { ask });

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.questions).toEqual(["제가 지원하는 모집단위의 고용형태는 무엇인가요?"]);
    expect(verdict.reason).not.toContain("같은 자리를 설명하는 표기");
  });

  it("모집분야가 하나뿐이면 제목 '청년인턴'과 고용형태 칸 '계약직'은 전과 같이 ①이고 함께 보여 준다", async () => {
    const title = "청년인턴 채용 공고";
    const posting = [title, "모집분야: 개발", "고용형태: 계약직"].join("\n");
    const ask = fakeAsk([candidate("제목", title, "인턴"), candidate("고용형태", "고용형태: 계약직", "계약직")]);

    const { verdict } = await judgePosting({ posting, condition: "employment", asOf: AS_OF }, { ask });

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.reason).toContain("이 공고에는 '인턴'과 '계약직'이 함께 적혀 있습니다.");
  });

  it("제목은 '청년인턴'이고 모집분야 두 곳이 모두 '계약직'이면 전과 같이 ①이다 (모집단위끼리는 같다)", async () => {
    const title = "청년인턴 채용 공고";
    const posting = [title, "모집분야: 개발", "고용형태: 계약직 (개발)", "모집분야: 영업", "고용형태: 계약직 (영업)"].join("\n");
    const ask = fakeAsk([
      candidate("제목", title, "인턴"),
      candidate("고용형태", "고용형태: 계약직 (개발)", "계약직"),
      candidate("고용형태", "고용형태: 계약직 (영업)", "계약직"),
    ]);

    const { verdict } = await judgePosting({ posting, condition: "employment", asOf: AS_OF }, { ask });

    expect(verdict.code).toBe("CONFIRMED");
  });

  it("모집단위가 모두 '인턴'이고 한 모집단위에만 '계약직' 줄이 더 있어도 ①이다 (세 번째 검토에서 찾음)", async () => {
    // 공고 끝의 공통 조건 줄('계약기간: 6개월 계약직')은 마지막 모집단위에 붙어 읽힌다. 모든 모집단위에 함께 적힌 형태(인턴)가 있다.
    const posting = [
      "청년인턴 채용 공고",
      "모집분야: 영업",
      "고용형태: 청년인턴 (영업)",
      "모집분야: 개발",
      "고용형태: 청년인턴 (개발)",
      "계약기간: 6개월 계약직",
    ].join("\n");
    const ask = fakeAsk([
      candidate("고용형태", "고용형태: 청년인턴 (영업)", "인턴"),
      candidate("고용형태", "고용형태: 청년인턴 (개발)", "인턴"),
      candidate("본문", "계약기간: 6개월 계약직", "계약직"),
    ]);

    const { verdict } = await judgePosting({ posting, condition: "employment", asOf: AS_OF }, { ask });

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.reason).not.toContain("모집단위마다 다르게");
  });

  it("같은 모집분야 아래의 두 줄이 어긋나면, 모집단위가 여럿이어도 그 두 줄을 근거로 ②다", async () => {
    const posting = [
      "2026년 하반기 직원 채용",
      "모집분야: 개발",
      "고용형태: 정규직",
      "근무조건: 1년 계약직으로 근무",
      "모집분야: 영업",
      "고용형태: 인턴",
    ].join("\n");
    const ask = fakeAsk([
      candidate("고용형태", "고용형태: 정규직", "정규직"),
      candidate("본문", "근무조건: 1년 계약직으로 근무", "계약직"),
      candidate("고용형태", "고용형태: 인턴", "인턴"),
    ]);

    const { verdict } = await judgePosting({ posting, condition: "employment", asOf: AS_OF }, { ask });

    expect(verdict.code).toBe("CONFLICT");
    expect(verdict.evidence.map((item) => item.text)).toEqual(["고용형태: 정규직", "근무조건: 1년 계약직으로 근무"]);
  });

  it("모집분야 표제가 하나뿐이면 제목과 고용형태 칸이 어긋날 때 전과 같이 ②다", async () => {
    const title = "정규직 개발자 채용 공고";
    const posting = [title, "모집분야: 개발", "고용형태: 계약직"].join("\n");
    const ask = fakeAsk([candidate("제목", title, "정규직"), candidate("고용형태", "고용형태: 계약직", "계약직")]);

    const { verdict } = await judgePosting({ posting, condition: "employment", asOf: AS_OF }, { ask });

    expect(verdict.code).toBe("CONFLICT");
  });

  it("모집분야가 여럿이어도 형태가 모두 같으면 ①이다", async () => {
    const posting = ["직원 채용", "모집분야: 영업", "고용형태: 정규직 (영업)", "모집분야: 개발", "고용형태: 정규직 (개발)"].join("\n");
    const ask = fakeAsk([
      candidate("고용형태", "고용형태: 정규직 (영업)", "정규직"),
      candidate("고용형태", "고용형태: 정규직 (개발)", "정규직"),
    ]);

    const { verdict } = await judgePosting({ posting, condition: "employment", asOf: AS_OF }, { ask });

    expect(verdict.code).toBe("CONFIRMED");
  });

  describe("표의 행으로 나눈 모집단위 — 모집분야 열과 고용형태 열이 있는 표 (검토에서 찾음. 11-22)", () => {
    // 근무지 열이 있는 표는 근무지와 같은 방법으로 읽는다. 근무지 열이 없는 표는 행을 모집단위로 읽지 못해
    // '영업 행은 정규직, 개발 행은 계약직'이 서로 다른 문장의 불일치(②)로 나왔다.
    const UNITS_REASON =
      "고용형태가 모집단위마다 다르게 적혀 있습니다. 어느 형태가 지원할 모집단위에 적용되는지 공고만으로 확인할 수 없습니다.";
    const judgeTable = async (lines: string[], quotes: [string, string][]) =>
      (
        await judgePosting(
          { posting: ["2026년 하반기 직원 채용", ...lines].join("\n"), condition: "employment", asOf: AS_OF },
          { ask: fakeAsk(quotes.map(([text, value]) => candidate("본문", text, value))) },
        )
      ).verdict;
    it.each([
      ["| 모집분야 | 고용형태 |", "| 인턴 관리 | 정규직 |", "CONFIRMED"],
      ["모집분야\t고용형태", "인턴 관리\t정규직", "CONFIRMED"],
      ["| 모집분야 | 고용형태 |", "| 인턴 관리 | 정규직, 계약직 |", "NO_EVIDENCE"],
    ])("형태 목록은 고용형태 열에서 읽는다 (%s, %s)", async (header, row, code) => {
      expect((await judgeTable([header, row], [[row, "정규직"]])).code).toBe(code);
    });

    it.each(["\t부산\t정규직, 계약직", "부산\t정규직, 계약직"])("모집분야가 빈 행 때문에 다른 행에서 확인한 형태 목록을 버리지 않는다 (%s)", async (row) => {
      const lines = ["모집분야\t근무지\t고용형태", "영업\t서울\t정규직, 계약직", row];
      expect((await judgeTable(lines, [["정규직, 계약직", "정규직"]])).code).toBe("NO_EVIDENCE");
    });

    it.each([
      "모집분야 | 인원 | 고용형태(계약기간)",
      "모집분야(직무) | 인원 | 고용형태",
      "모집분야 (직무)\t인원\t고용형태 (기간)",
    ])("머리 칸에 괄호 설명이 붙은 표도 읽는다. 행마다 형태가 다르면 ④다 (%s) (#34 검토, CodeRabbit)", async (header) => {
      const cut = (row: string) => (header.includes("\t") ? row.replaceAll(" | ", "\t") : row);
      const rows = [cut("영업 | 2명 | 정규직"), cut("물류 | 1명 | 계약직")];
      const verdict = await judgeTable([header, ...rows], [[rows[0], "정규직"], [rows[1], "계약직"]]);

      expect(verdict.code).toBe("NO_EVIDENCE");
      expect(verdict.reason).toBe(UNITS_REASON);
    });

    it.each(["모집분야 | 고용형태", "모집분야 | 근무지 | 고용형태"])("대괄호 아래 표의 같은 직무는 상위 모집단위까지 견준다 (%s)", async (header) => {
      const sales = header.includes("근무지") ? "영업 | 서울 | " : "영업 | ";
      const lines = ["[신입]", header, sales + "인턴", "", "[경력]", header, sales + "정규직"];
      expect((await judgeTable(lines, [["인턴", "인턴"], ["정규직", "정규직"]])).code).toBe("NO_EVIDENCE");
    });

    const TABS = ["모집분야\t인원\t고용형태", "영업\t2명\t정규직", "개발\t1명\t계약직"];
    const PIPES = ["| 모집분야 | 고용형태 |", "| --- | --- |", "| 영업 | 정규직 |", "| 개발 | 계약직 |"];

    it.each([
      ["세로줄 표, 모집분야 칸이 빈 행", ["| 모집분야 | 근무내용 | 고용형태 |", "| 영업 | 내근 | 정규직 |", "|  | 외근 | 계약직 |", "| 개발 | 백엔드 | 정규직 (개발) |"],
        [["| 영업 | 내근 | 정규직 |", "정규직"], ["|  | 외근 | 계약직 |", "계약직"], ["| 개발 | 백엔드 | 정규직 (개발) |", "정규직"]]],
      ["탭 표, 맨 앞 칸이 비어 칸 수가 줄어든 행", ["모집분야\t근무내용\t고용형태", "영업\t내근\t정규직", "\t외근\t계약직", "개발\t백엔드\t정규직 (개발)"],
        [["영업\t내근\t정규직", "정규직"], ["외근\t계약직", "계약직"], ["개발\t백엔드\t정규직 (개발)", "정규직"]]],
    ] as [string, string[], [string, string][]][])("표 안의 행인데 모집분야 칸이 비었으면 모집단위 밖의 표기로 세지 않는다 (④ · #33 여섯 번째 검토): %s", async (_name, lines, quotes) => {
      // 위 칸과 합친 행이다. 밖의 표기로 세면 '계약직이 모든 모집단위와 어긋난다'는 틀린 ②가 난다. 그 행만의 자리로 센다.
      const verdict = await judgeTable(lines, quotes);

      expect(verdict.code).toBe("NO_EVIDENCE");
      expect(verdict.reason).toBe(UNITS_REASON);
    });

    it("두 게시본의 표에서 모집분야 칸이 빈 행이 같은 줄 번호에 있어도, 서로 다른 행을 한 자리로 묶지 않는다 (④ · #33 일곱 번째 검토)", async () => {
      // 빈 칸 행의 열쇠에 줄 번호를 쓰면 '영업·외근의 계약직'과 '개발·프론트의 정규직'이 한 자리가 되어 틀린 ②가 난다.
      const { verdict } = await judgePosting(
        {
          posting: ["직원 채용", "모집분야 | 근무내용 | 고용형태", "영업 | 내근 | 정규직", " | 외근 | 계약직", "개발 | 백엔드 | 정규직"].join("\n"),
          comparison: ["직원 채용", "모집분야 | 근무내용 | 고용형태", "개발 | 백엔드 | 정규직", " | 프론트 | 정규직", "영업 | 내근 | 정규직"].join("\n"),
          condition: "employment",
          asOf: AS_OF,
        },
        {
          ask: fakeAsk([
            candidate("고용형태", "영업 | 내근 | 정규직", "정규직"),
            candidate("고용형태", "| 외근 | 계약직", "계약직"),
            candidate("고용형태", "개발 | 백엔드 | 정규직", "정규직"),
            { ...candidate("고용형태", "개발 | 백엔드 | 정규직", "정규직"), source: "comparison" },
            { ...candidate("고용형태", "| 프론트 | 정규직", "정규직"), source: "comparison" },
            { ...candidate("고용형태", "영업 | 내근 | 정규직", "정규직"), source: "comparison" },
          ]),
        },
      );

      expect(verdict.code).toBe("NO_EVIDENCE");
      expect(verdict.reason).toBe(UNITS_REASON);
    });

    it("모든 행이 같은 형태이면 모집분야 칸이 빈 행이 있어도 ①이다", async () => {
      const verdict = await judgeTable(
        ["| 모집분야 | 근무내용 | 고용형태 |", "| 영업 | 내근 | 정규직 |", "|  | 외근 | 정규직 (외근) |", "| 개발 | 백엔드 | 정규직 (개발) |"],
        [["| 영업 | 내근 | 정규직 |", "정규직"], ["|  | 외근 | 정규직 (외근) |", "정규직"], ["| 개발 | 백엔드 | 정규직 (개발) |", "정규직"]],
      );

      expect(verdict.code).toBe("CONFIRMED");
    });

    it("모집단위를 알리는 열이 둘이면(모집분야, 직무) 두 열의 값을 모두 모집단위의 열쇠에 넣는다 (④ · CodeRabbit)", async () => {
      // 모집분야 열만 보면 '영업 | 내근'과 '영업 | 외근'이 같은 자리가 되어 틀린 ②가 난다.
      const verdict = await judgeTable(
        ["모집분야 | 직무 | 고용형태", "영업 | 내근 | 정규직", "영업 | 외근 | 계약직"],
        [["영업 | 내근 | 정규직", "정규직"], ["영업 | 외근 | 계약직", "계약직"]],
      );

      expect(verdict.code).toBe("NO_EVIDENCE");
      expect(verdict.reason).toBe(UNITS_REASON);
    });

    it.each([
      ["탭으로 나눈 표, AI가 행을 옮김", TABS, [["영업\t2명\t정규직", "정규직"], ["개발\t1명\t계약직", "계약직"]]],
      ["탭으로 나눈 표, AI가 칸의 값만 옮김", TABS, [["정규직", "정규직"], ["계약직", "계약직"]]],
      ["세로줄로 나눈 표, AI가 행을 옮김", PIPES, [["| 영업 | 정규직 |", "정규직"], ["| 개발 | 계약직 |", "계약직"]]],
      ["세로줄로 나눈 표, AI가 칸의 값만 옮김", PIPES, [["정규직", "정규직"], ["계약직", "계약직"]]],
    ] as [string, string[], [string, string][]][])("행마다 형태가 다르면 ②가 아니라 ④다: %s", async (_name, lines, quotes) => {
      const verdict = await judgeTable(lines, quotes);

      expect(verdict.code).toBe("NO_EVIDENCE");
      expect(verdict.reason).toBe(UNITS_REASON);
    });

    it("빈 줄 뒤에 이어지는 다른 표의 행은 앞 표의 모집단위로 읽지 않는다 (#33 검토에서 찾음)", async () => {
      // 둘째 표에는 모집분야 열이 없다. 그 행의 첫 칸('수습', '정규')을 모집단위로 읽으면 한 자리의 불일치가 ④로 바뀐다.
      const verdict = await judgeTable(
        ["모집분야\t고용형태", "영업\t정규직", "", "구분\t형태", "수습\t계약직 3개월", "정규\t정규직 (수습 뒤)"],
        [["정규직", "정규직"], ["계약직 3개월", "계약직"]],
      );

      expect(verdict.code).toBe("CONFLICT");
    });

    it("세 행은 정규직, 한 행은 계약직이어도 ④다", async () => {
      const verdict = await judgeTable(
        ["모집분야\t고용형태", "영업\t정규직", "물류\t정규직", "품질\t정규직", "회계\t계약직"],
        [["정규직", "정규직"], ["계약직", "계약직"]],
      );

      expect(verdict.code).toBe("NO_EVIDENCE");
      expect(verdict.reason).toBe(UNITS_REASON);
    });

    it("모든 행의 형태가 같으면 ①이다", async () => {
      const verdict = await judgeTable(["모집분야\t고용형태", "영업\t정규직", "개발\t정규직"], [["정규직", "정규직"]]);

      expect(verdict.code).toBe("CONFIRMED");
    });

    it("표 밖의 문장이 모든 행과 어긋나면 ②다", async () => {
      const verdict = await judgeTable(
        ["모집분야\t고용형태", "영업\t정규직", "개발\t정규직", "", "유의사항: 본 채용은 1년 계약직 채용입니다."],
        [["정규직", "정규직"], ["유의사항: 본 채용은 1년 계약직 채용입니다.", "계약직"]],
      );

      expect(verdict.code).toBe("CONFLICT");
    });

    it.each([
      [["구분\t내용", "고용형태\t정규직", "비고\t입사 후 1년은 계약직으로 근무"]],
      [["모집분야 | 영업", "고용형태 | 정규직", "비고 | 입사 후 1년은 계약직으로 근무"]],
    ])("모집분야 열과 고용형태 열이 함께 있는 표가 아니면 행을 모집단위로 읽지 않는다 (전과 같이 ②): %j", async (lines) => {
      const verdict = await judgeTable(lines, [["정규직", "정규직"], ["입사 후 1년은 계약직으로 근무", "계약직"]]);

      expect(verdict.code).toBe("CONFLICT");
    });
  });

  describe("한 문장에 형태를 나란히 적었는데 AI가 하나만 옮긴 경우 (검토에서 찾음. 11-22)", () => {
    // 엔진은 AI가 형태마다 나눠 답해야 목록인 줄 안다. AI가 '정규직'만 옮기면 '정규직'으로 ①이 나왔다.
    // 코드가 문장을 읽어, 나열하는 말로 갈린 다른 마디의 형태를 더한다.
    const judgeOne = async (text: string, value: string, conversion = "") =>
      (
        await judgePosting(
          { posting: ["직원 채용", text].join("\n"), condition: "employment", asOf: AS_OF },
          { ask: fakeAsk([candidate("고용형태", text, value, conversion)]) },
        )
      ).verdict;

    it.each([
      ["고용형태: 정규직, 계약직 근무 (주말 제외)", "정규직", "정규직, 계약직"],
      ["고용형태: 신입은 인턴, 경력은 정규직", "인턴", "인턴, 정규직"],
      ["고용형태: 정규직, 계약직", "정규직", "정규직, 계약직"],
      ["고용형태: 정규직 또는 계약직", "계약직", "정규직, 계약직"], // 문장에 적힌 순서대로 보여 준다
      ["고용형태: 정규직/계약직/인턴", "정규직", "정규직, 계약직, 인턴"],
      ["고용형태: 인턴 및 계약직(1년)", "인턴", "인턴, 계약직"],
      ["고용형태: 무기계약직, 계약직", "무기계약직", "무기계약직, 계약직"],
    ])("'%s'에서 '%s'만 옮겨도 ①을 내지 않고 ④다", async (text, value, listed) => {
      const verdict = await judgeOne(text, value);

      expect(verdict.code).toBe("NO_EVIDENCE");
      expect(verdict.reason).toContain(`공고의 한 문장에 고용형태가 여러 가지 적혀 있습니다(${listed})`);
    });

    it.each([
      ["고용형태: 정규직, 계약직 아님", "정규직", ""],
      ["고용형태: 정규직, 수습 3개월", "정규직", ""],
      ["고용형태: 계약직 (1년, 평가 후 정규직 전환 가능)", "계약직", "기준없음"],
      ["고용형태: 계약직 1년, 평가 후 정규직 전환 가능", "계약직", "기준없음"],
      ["고용형태: 체험형 인턴 (기한의 정함이 있는 기간제근로자)", "인턴", ""],
      ["고용형태: 비정규직(계약직), 1년", "비정규직", ""],
      ["고용형태: 정규직, 근무성적 우수자 무기계약직 전환", "정규직", ""],
      ["고용형태: 정규직, 인턴 경험자 우대", "정규직", ""],
      ["고용형태: 계약직, 정규직과 동일한 복지 제공", "계약직", ""],
      ["고용형태: 정규직 / 계약직 근무 경력 인정", "정규직", ""],
      ["고용형태: 정규직, 인턴 수료자 가점", "정규직", ""],
      ["고용형태: 인턴, 계약직으로 전환 가능", "인턴", ""],
      ["고용형태: 인턴, 평가 후 계약직 전환", "인턴", ""],
    ])("한 형태만 적은 '%s'는 전과 같이 ①이다", async (text, value, conversion) => {
      expect((await judgeOne(text, value, conversion)).code).toBe("CONFIRMED");
    });
  });

  describe("같은 고용형태 줄이 여러 모집단위에 똑같이 적힌 공고 (실제 AI 호출에서 찾음. 11-22)", () => {
    // 모집분야 여섯 곳 가운데 네 곳이 '고용형태: 정규직', 한 곳이 계약직, 한 곳이 인턴인 공고에서 ②가 나왔다.
    // 똑같은 줄이 여러 모집단위에 있으면 어느 모집단위의 것인지 정하지 못해 '모집단위 밖의 표기'로 셌고,
    // 그 표기가 남은 모집단위들과 모두 어긋난다고 보았기 때문이다. 그 줄은 그것이 적힌 모집단위 모두의 표기다.
    const UNITS_REASON =
      "고용형태가 모집단위마다 다르게 적혀 있습니다. 어느 형태가 지원할 모집단위에 적용되는지 공고만으로 확인할 수 없습니다.";
    const judgeEmploymentOf = async (lines: string[], candidates: unknown[]) =>
      (await judgePosting({ posting: lines.join("\n"), condition: "employment", asOf: AS_OF }, { ask: fakeAsk(candidates) })).verdict;
    const THREE_FORMS = [
      candidate("고용형태", "고용형태: 정규직", "정규직"),
      candidate("고용형태", "고용형태: 계약직", "계약직"),
      candidate("고용형태", "고용형태: 인턴", "인턴"),
    ];

    it("모집분야 네 곳은 정규직, 한 곳은 계약직, 한 곳은 인턴이면 ②가 아니라 ④다", async () => {
      const verdict = await judgeEmploymentOf(
        [
          "2026년 하반기 직원 공개채용",
          ...["영업관리", "물류운영", "품질관리", "생산기술"].flatMap((role) => [`모집분야: ${role}`, "고용형태: 정규직"]),
          "모집분야: 재무회계",
          "고용형태: 계약직",
          "모집분야: 고객지원",
          "고용형태: 인턴",
        ],
        THREE_FORMS,
      );

      expect(verdict.code).toBe("NO_EVIDENCE");
      expect(verdict.reason).toBe(UNITS_REASON);
      expect(verdict.questions).toEqual(["제가 지원하는 모집단위의 고용형태는 무엇인가요?"]);
    });

    it("대괄호 표제 두 곳은 정규직, 한 곳은 계약직이어도 ④다", async () => {
      const verdict = await judgeEmploymentOf(
        ["직원 채용", "[영업]", "고용형태: 정규직", "[물류]", "고용형태: 정규직", "[회계]", "고용형태: 계약직"],
        THREE_FORMS.slice(0, 2),
      );

      expect(verdict.code).toBe("NO_EVIDENCE");
      expect(verdict.reason).toBe(UNITS_REASON);
    });

    it.each([
      [["모집분야: 영업", "고용형태: 정규직", "모집분야: 회계", "고용형태: 계약직 (1년, 평가 후 정규직 전환 가능)"]],
      [["[영업]", "고용형태: 정규직", "[회계]", "고용형태: 계약직 (1년, 평가 후 정규직 전환 가능)"]],
      [["[모집분야] 영업", "[고용형태] 정규직", "[모집분야] 회계", "[고용형태] 계약직 (1년, 평가 후 정규직 전환 가능)"]],
    ])(
      "AI가 칸 이름 없이 값만 옮겨도('정규직'), 다른 모집단위의 '정규직 전환' 줄을 그 표기가 적힌 곳으로 세지 않는다 (④): %j",
      async (lines) => {
        // 실제 AI 호출에서 나온 모양이다. '정규직'이라는 글자는 '계약직 (… 정규직 전환 가능)' 줄에도 들어 있다.
        const verdict = await judgeEmploymentOf(
          ["2026년 하반기 직원 공개채용", ...lines],
          [candidate("고용형태", "정규직", "정규직"), candidate("고용형태", "계약직 (1년, 평가 후 정규직 전환 가능)", "계약직", "기준없음")],
        );

        expect(verdict.code).toBe("NO_EVIDENCE");
        expect(verdict.reason).toBe(UNITS_REASON);
      },
    );

    it("모든 모집단위에 똑같은 줄만 적혀 있으면 ①이다", async () => {
      const verdict = await judgeEmploymentOf(
        ["직원 채용", "모집분야: 영업", "고용형태: 정규직", "모집분야: 개발", "고용형태: 정규직"],
        THREE_FORMS.slice(0, 1),
      );

      expect(verdict.code).toBe("CONFIRMED");
    });

    it("제목은 '정규직'인데 모든 모집단위에 똑같이 '고용형태: 계약직'이 적혀 있으면 ②다", async () => {
      const title = "정규직 직원 채용";
      const verdict = await judgeEmploymentOf(
        [title, "모집분야: 영업", "고용형태: 계약직", "모집분야: 개발", "고용형태: 계약직"],
        [candidate("제목", title, "정규직"), THREE_FORMS[1]],
      );

      expect(verdict.code).toBe("CONFLICT");
    });

    it("제목은 '정규직'이고 모집단위 두 곳은 정규직, 한 곳은 계약직이면 ④다 (제목이 모든 모집단위와 어긋나지는 않는다)", async () => {
      const title = "정규직 직원 채용";
      const verdict = await judgeEmploymentOf(
        [title, "모집분야: 영업", "고용형태: 정규직", "모집분야: 물류", "고용형태: 정규직", "모집분야: 회계", "고용형태: 계약직"],
        [candidate("제목", title, "정규직"), ...THREE_FORMS.slice(0, 2)],
      );

      expect(verdict.code).toBe("NO_EVIDENCE");
      expect(verdict.reason).toBe(UNITS_REASON);
    });

    it("똑같은 줄이 적힌 두 모집단위 가운데 한 곳에만 어긋나는 줄이 더 있으면 그 모집단위의 두 줄을 근거로 ②다", async () => {
      const verdict = await judgeEmploymentOf(
        ["직원 채용", "모집분야: 영업", "고용형태: 정규직", "모집분야: 개발", "고용형태: 정규직", "근무조건: 1년 계약직으로 근무"],
        [THREE_FORMS[0], candidate("본문", "근무조건: 1년 계약직으로 근무", "계약직")],
      );

      expect(verdict.code).toBe("CONFLICT");
      expect(verdict.evidence.map((item) => item.text)).toEqual(["고용형태: 정규직", "근무조건: 1년 계약직으로 근무"]);
    });
  });

  describe("대괄호 표제로 나눈 모집단위 ('[영업]', '[개발]')", () => {
    it("기준 공고는 '모집분야: 영업', 두 번째 게시본은 '[영업]'으로 적어도 이름이 같으면 같은 모집단위다 (② · #17 검토에서 찾음)", async () => {
      const { verdict } = await judgePosting(
        {
          posting: ["직원 채용", "모집분야: 영업", "고용형태: 정규직 (영업)", "모집분야: 개발", "고용형태: 정규직 (개발)"].join("\n"),
          comparison: ["[영업]", "고용형태: 계약직 (영업)", "[개발]", "고용형태: 계약직 (개발)"].join("\n"),
          condition: "employment",
          asOf: AS_OF,
        },
        {
          ask: fakeAsk([
            candidate("고용형태", "고용형태: 정규직 (영업)", "정규직"),
            candidate("고용형태", "고용형태: 정규직 (개발)", "정규직"),
            { ...candidate("고용형태", "고용형태: 계약직 (영업)", "계약직"), source: "comparison" },
            { ...candidate("고용형태", "고용형태: 계약직 (개발)", "계약직"), source: "comparison" },
          ]),
        },
      );

      expect(verdict.code).toBe("CONFLICT");
    });

    // 표제를 '모집분야: 영업'으로 적으면 ④인데 '[영업]'으로 적으면 ②가 나왔다 (Codex가 찾음. 11-22).
    // 정상적인 공고를 보고 회사가 말을 바꿨다고 읽히면 안 된다.
    const UNITS_REASON =
      "고용형태가 모집단위마다 다르게 적혀 있습니다. 어느 형태가 지원할 모집단위에 적용되는지 공고만으로 확인할 수 없습니다.";
    const judgeEmploymentOf = async (lines: string[], candidates: unknown[]) =>
      (await judgePosting({ posting: lines.join("\n"), condition: "employment", asOf: AS_OF }, { ask: fakeAsk(candidates) })).verdict;

    it("'[영업]' 아래는 정규직, '[개발]' 아래는 계약직이면 ②가 아니라 ④이고 지원할 모집단위의 형태를 묻는다", async () => {
      const verdict = await judgeEmploymentOf(
        ["2026년 하반기 직원 채용", "[영업]", "고용형태: 정규직", "[개발]", "고용형태: 계약직"],
        [candidate("고용형태", "고용형태: 정규직", "정규직"), candidate("고용형태", "고용형태: 계약직", "계약직")],
      );

      expect(verdict.code).toBe("NO_EVIDENCE");
      expect(verdict.reason).toBe(UNITS_REASON);
      expect(verdict.questions).toEqual(["제가 지원하는 모집단위의 고용형태는 무엇인가요?"]);
      expect(verdict.evidence.map((item) => item.text)).toEqual(["고용형태: 정규직", "고용형태: 계약직"]);
    });

    it.each([
      [["[영업] 정규직", "[개발] 계약직"]],
      [["■ [영업] 정규직", "■ [개발] 계약직"]],
      [["- [영업] 정규직", "- [개발] 계약직"]],
      [["【영업】 정규직", "【개발】 계약직"]],
      [["1. [영업] 정규직", "2. [개발] 계약직"]],
    ])("표제와 형태를 한 줄에 적어도 ④다: %j", async (lines) => {
      const verdict = await judgeEmploymentOf(
        ["2026년 하반기 직원 채용", ...lines],
        [candidate("본문", lines[0], "정규직"), candidate("본문", lines[1], "계약직")],
      );

      expect(verdict.code).toBe("NO_EVIDENCE");
      expect(verdict.reason).toBe(UNITS_REASON);
    });

    it("'[모집분야] 영업'처럼 대괄호 안이 칸 이름이면 뒤에 적힌 이름이 모집단위다 (④)", async () => {
      const verdict = await judgeEmploymentOf(
        ["2026년 하반기 직원 채용", "[모집분야] 영업", "고용형태: 정규직", "[모집분야] 개발", "고용형태: 계약직"],
        [candidate("고용형태", "고용형태: 정규직", "정규직"), candidate("고용형태", "고용형태: 계약직", "계약직")],
      );

      expect(verdict.code).toBe("NO_EVIDENCE");
      expect(verdict.reason).toBe(UNITS_REASON);
    });

    it.each([
      [["[모집분야] 영업", "[고용형태] 정규직", "[근무지] 서울 강남구", "[모집분야] 개발", "[고용형태] 계약직", "[근무지] 서울 강남구"]],
      [["[영업]", "[고용형태] 정규직", "[근무지] 서울 강남구", "[개발]", "[고용형태] 계약직", "[근무지] 서울 강남구"]],
      [["[모집분야]", "영업", "[고용형태] 정규직", "[모집분야]", "개발", "[고용형태] 계약직"]],
    ])("모든 칸을 대괄호로 적은 양식에서도 '[고용형태]' 칸은 그 위의 모집단위에 딸린다 (④): %j", async (lines) => {
      const verdict = await judgeEmploymentOf(
        ["2026년 하반기 직원 채용", ...lines],
        [candidate("고용형태", "[고용형태] 정규직", "정규직"), candidate("고용형태", "[고용형태] 계약직", "계약직")],
      );

      expect(verdict.code).toBe("NO_EVIDENCE");
      expect(verdict.reason).toBe(UNITS_REASON);
    });

    it("'[영업]'은 인턴, '[개발]'은 계약직이면 서로 맞는 표기여도 같은 자리가 아니라 ④다", async () => {
      const verdict = await judgeEmploymentOf(
        ["2026년 하반기 직원 채용", "[영업]", "고용형태: 인턴", "[개발]", "고용형태: 계약직"],
        [candidate("고용형태", "고용형태: 인턴", "인턴"), candidate("고용형태", "고용형태: 계약직", "계약직")],
      );

      expect(verdict.code).toBe("NO_EVIDENCE");
      expect(verdict.reason).toBe(UNITS_REASON);
    });

    it("대괄호 표제가 여럿이어도 형태가 모두 같으면 ①이다", async () => {
      const verdict = await judgeEmploymentOf(
        ["직원 채용", "[영업] 정규직 (영업)", "[개발] 정규직 (개발)"],
        [candidate("본문", "[영업] 정규직 (영업)", "정규직"), candidate("본문", "[개발] 정규직 (개발)", "정규직")],
      );

      expect(verdict.code).toBe("CONFIRMED");
    });

    it.each([
      [["[근무조건]", "고용형태: 정규직", "[기타사항]", "입사 후 1년은 계약직으로 근무"]],
      [["[고용형태] 정규직", "[유의사항] 입사 후 1년은 계약직으로 근무"]],
      [["[근무 조건]", "고용형태: 정규직", "[지원자격]", "입사 후 1년은 계약직으로 근무"]],
      [["[모집분야] 영업", "고용형태: 정규직", "[채용 절차 안내]", "입사 후 1년은 계약직으로 근무"]],
    ])("'[근무조건]', '[기타사항]' 같은 칸 이름은 모집단위가 아니다. 두 칸의 형태가 어긋나면 전과 같이 ②다: %j", async (lines) => {
      const formLine = lines.find((line) => line.includes("정규직")) ?? "";
      const verdict = await judgeEmploymentOf(
        ["영업 담당자 채용", ...lines],
        [candidate("고용형태", formLine, "정규직"), candidate("본문", "입사 후 1년은 계약직으로 근무", "계약직")],
      );

      expect(verdict.code).toBe("CONFLICT");
    });

    it("제목은 '정규직'인데 대괄호 모집단위가 모두 '계약직'이면 ②다 (어느 모집단위에 지원해도 어긋난다)", async () => {
      const title = "정규직 직원 채용";
      const verdict = await judgeEmploymentOf(
        [title, "[영업] 계약직 (영업)", "[개발] 계약직 (개발)"],
        [
          candidate("제목", title, "정규직"),
          candidate("본문", "[영업] 계약직 (영업)", "계약직"),
          candidate("본문", "[개발] 계약직 (개발)", "계약직"),
        ],
      );

      expect(verdict.code).toBe("CONFLICT");
    });

    it("한 대괄호 모집단위 안의 두 줄이 어긋나면 그 두 줄을 근거로 ②다", async () => {
      const verdict = await judgeEmploymentOf(
        ["2026년 하반기 직원 채용", "[개발]", "고용형태: 정규직", "근무조건: 1년 계약직으로 근무", "[영업]", "고용형태: 인턴"],
        [
          candidate("고용형태", "고용형태: 정규직", "정규직"),
          candidate("본문", "근무조건: 1년 계약직으로 근무", "계약직"),
          candidate("고용형태", "고용형태: 인턴", "인턴"),
        ],
      );

      expect(verdict.code).toBe("CONFLICT");
      expect(verdict.evidence.map((item) => item.text)).toEqual(["고용형태: 정규직", "근무조건: 1년 계약직으로 근무"]);
    });

    it("대괄호 모집단위가 하나뿐이면 전과 같이 ②다", async () => {
      const title = "정규직 개발자 채용 공고";
      const verdict = await judgeEmploymentOf(
        [title, "[개발]", "고용형태: 계약직"],
        [candidate("제목", title, "정규직"), candidate("고용형태", "고용형태: 계약직", "계약직")],
      );

      expect(verdict.code).toBe("CONFLICT");
    });

    it("두 대괄호 모집단위에 똑같이 적힌 형태와 공통 칸의 형태가 어긋나면 ②다 (어느 모집단위에 지원해도 어긋난다)", async () => {
      const verdict = await judgeEmploymentOf(
        ["직원 채용", "[영업]", "고용형태: 정규직", "[개발]", "고용형태: 정규직", "[공통 근무조건]", "입사 후 1년은 계약직으로 근무"],
        [candidate("고용형태", "고용형태: 정규직", "정규직"), candidate("본문", "입사 후 1년은 계약직으로 근무", "계약직")],
      );

      expect(verdict.code).toBe("CONFLICT");
    });

    it("기준 공고는 '모집분야: 영업', 두 번째 게시본은 '[영업]'으로 적어도 이름이 같으면 같은 모집단위다 (② · #17 검토에서 찾음)", async () => {
      const { verdict } = await judgePosting(
        {
          posting: ["직원 채용", "모집분야: 영업", "고용형태: 정규직 (영업)", "모집분야: 개발", "고용형태: 정규직 (개발)"].join("\n"),
          comparison: ["[영업]", "고용형태: 계약직 (영업)", "[개발]", "고용형태: 계약직 (개발)"].join("\n"),
          condition: "employment",
          asOf: AS_OF,
        },
        {
          ask: fakeAsk([
            candidate("고용형태", "고용형태: 정규직 (영업)", "정규직"),
            candidate("고용형태", "고용형태: 정규직 (개발)", "정규직"),
            { ...candidate("고용형태", "고용형태: 계약직 (영업)", "계약직"), source: "comparison" },
            { ...candidate("고용형태", "고용형태: 계약직 (개발)", "계약직"), source: "comparison" },
          ]),
        },
      );

      expect(verdict.code).toBe("CONFLICT");
    });

    it.each([
      [["[모집분야] 영업", "[근무지역] 서울", "[고용형태] 정규직", "[모집분야] 개발", "[근무지역] 부산", "[고용형태] 계약직"]],
      [["[모집분야] 영업", "[회사 강점] 업계 1위", "[고용형태] 정규직", "[모집분야] 개발", "[회사 강점] 업계 1위", "[고용형태] 계약직"]],
      [["[영업]", "[근무지역] 서울", "[고용형태] 정규직", "[개발]", "[근무지역] 부산", "[고용형태] 계약직"]],
      [["[영업]", "[경력] 신입", "[고용형태] 정규직", "[개발]", "[경력] 3년 이상", "[고용형태] 계약직"]],
      [["[영업]", "[우리 팀 이야기] 자율 출퇴근", "[고용형태] 정규직", "[개발]", "[우리 팀 이야기] 코드 리뷰", "[고용형태] 계약직"]],
    ])("모집단위마다 되풀이되는 칸 이름은 목록에 없어도 모집단위로 세지 않는다 (④ · #20 검토에서 찾음): %j", async (lines) => {
      const verdict = await judgeEmploymentOf(
        ["2026년 하반기 직원 채용", ...lines],
        [candidate("고용형태", "[고용형태] 정규직", "정규직"), candidate("고용형태", "[고용형태] 계약직", "계약직")],
      );

      expect(verdict.code).toBe("NO_EVIDENCE");
      expect(verdict.reason).toBe(UNITS_REASON);
    });

    it("칸마다 모집단위 이름을 되풀이해 적은 양식도 읽는다 ('[담당업무]' 아래 [영업]·[개발], '[근무조건]' 아래 [영업]·[개발])", async () => {
      const verdict = await judgeEmploymentOf(
        ["2026년 하반기 직원 채용", "[담당업무]", "[영업] 고객사 관리", "[개발] 서버 개발", "[근무조건]", "[영업] 정규직", "[개발] 계약직"],
        [candidate("본문", "[영업] 정규직", "정규직"), candidate("본문", "[개발] 계약직", "계약직")],
      );

      expect(verdict.code).toBe("NO_EVIDENCE");
      expect(verdict.reason).toBe(UNITS_REASON);
    });

    it.each([
      ["[한국가나공사] 2026년 체험형 청년인턴 채용"],
      ["[가나다시스템] 체험형 청년인턴 모집 공고"],
    ])("제목이 '[회사명]'으로 시작해도 회사 이름을 모집단위로 세지 않는다 (① · #20 검토에서 찾음): %s", async (title) => {
      // 제목은 '청년인턴', 공통 칸은 '계약직', 모집단위는 모두 '인턴'. 인턴과 계약직은 한 자리를 설명하는 표기다 (기준 문서 4-2 C).
      const verdict = await judgeEmploymentOf(
        [title, "고용형태: 기간제 계약직", "[사무] 체험형 인턴", "[기술] 체험형 인턴 (기술)"],
        [
          candidate("제목", title, "인턴"),
          candidate("고용형태", "고용형태: 기간제 계약직", "계약직"),
          candidate("본문", "[사무] 체험형 인턴", "인턴"),
          candidate("본문", "[기술] 체험형 인턴 (기술)", "인턴"),
        ],
      );

      expect(verdict.code).toBe("CONFIRMED");
    });

    it.each([
      [["[인재상]", "도전하는 사람", "[근무환경]", "자율 출퇴근", "[고용형태]", "[영업] 정규직", "[개발] 계약직", "[근무지]", "[영업] 서울 강남구", "[개발] 서울 강남구"], "[영업] 정규직", "[개발] 계약직"],
      [["[인재상]", "도전하는 사람", "[근무환경]", "자율 출퇴근", "[고용형태]", "[영업]", "정규직", "[개발]", "계약직"], "정규직", "계약직"],
      [["[영업]", "[계약] 정규직", "[개발]", "[계약] 계약직"], "[계약] 정규직", "[계약] 계약직"],
    ])(
      "목록에 없는 칸 이름이 한 번씩 여럿 있어도, 칸 아래 되풀이된 모집단위를 가른다 (④ · #33 검토에서 찾음): %j",
      async (lines, first, second) => {
        // 한 번만 나오는 이름이 둘 이상이면 되풀이되는 이름을 칸 이름으로 보던 방식이 이 글에서 틀린 ②를 냈다.
        // 한 번 나오는 이름과 되풀이되는 이름을 둘 다 모집단위의 열쇠에 넣어, 어느 쪽이 모집단위든 다른 자리로 센다.
        const verdict = await judgeEmploymentOf(
          ["2026년 하반기 직원 채용", ...lines],
          [candidate("본문", first, "정규직"), candidate("본문", second, "계약직")],
        );

        expect(verdict.code).toBe("NO_EVIDENCE");
        expect(verdict.reason).toBe(UNITS_REASON);
      },
    );

    it.each([
      [["[신입]", "고용형태: 인턴", "[경력]", "고용형태: 정규직"], "고용형태: 인턴", "인턴", "고용형태: 정규직", "정규직"],
      [["[신입] 인턴", "[경력] 정규직"], "[신입] 인턴", "인턴", "[경력] 정규직", "정규직"],
      [["[학력 무관] 계약직", "[대졸] 정규직"], "[학력 무관] 계약직", "계약직", "[대졸] 정규직", "정규직"],
    ])(
      "'[신입]'·'[경력]'처럼 칸 이름으로도 쓰이는 말로 나눈 모집단위도 가른다 (④ · #33 검토에서 찾음): %j",
      async (lines, first, firstForm, second, secondForm) => {
        // 칸 이름 목록에 '경력'을 넣었더니 '[경력]' 모집단위가 칸 이름이 되어 틀린 ②가 나왔다.
        // 두 이름을 함께 열쇠에 넣는 방식이라 목록에 없는 칸 이름은 따로 적어 둘 필요가 없다.
        const verdict = await judgeEmploymentOf(
          ["2026년 하반기 직원 채용", ...lines],
          [candidate("본문", first, firstForm), candidate("본문", second, secondForm)],
        );

        expect(verdict.code).toBe("NO_EVIDENCE");
        expect(verdict.reason).toBe(UNITS_REASON);
      },
    );

    it.each([
      [["[일반전형] 정규직", "[장애인전형] 계약직"], "[일반전형] 정규직", "정규직", "[장애인전형] 계약직", "계약직"],
      [["[고졸 대상] 인턴", "[대졸 대상] 정규직"], "[고졸 대상] 인턴", "인턴", "[대졸 대상] 정규직", "정규직"],
      [["[전일제] 정규직", "[단시간] 계약직"], "[전일제] 정규직", "정규직", "[단시간] 계약직", "계약직"],
      [["[주간 근무조] 정규직", "[야간 근무조] 계약직"], "[주간 근무조] 정규직", "정규직", "[야간 근무조] 계약직", "계약직"],
    ])(
      "칸 이름처럼 끝나지만 자리를 나누는 이름('[일반전형]', '[고졸 대상]', '[단시간]')도 모집단위로 가른다 (④): %j",
      async (lines, first, firstForm, second, secondForm) => {
        // '전형', '대상', '시간'으로 끝나면 칸 이름으로 보던 방식은 이런 글에서 틀린 ②를 낸다.
        // 칸 이름은 잘 알려진 이름 그대로일 때만 칸 이름으로 본다.
        const verdict = await judgeEmploymentOf(
          ["2026년 하반기 직원 채용", ...lines],
          [candidate("본문", first, firstForm), candidate("본문", second, secondForm)],
        );

        expect(verdict.code).toBe("NO_EVIDENCE");
        expect(verdict.reason).toBe(UNITS_REASON);
      },
    );

    it.each([
      [["[근무조건 및 복리후생]", "고용형태: 정규직", "[기타 유의사항]", "입사 후 1년은 계약직으로 근무"]],
      [["[자격요건·우대사항]", "고용형태: 정규직", "[전형절차 및 일정]", "입사 후 1년은 계약직으로 근무"]],
      [["[공통 근무조건]", "고용형태: 정규직", "[채용 절차 안내]", "입사 후 1년은 계약직으로 근무"]],
      [["[근로조건]", "고용형태: 정규직", "[채용 안내]", "입사 후 1년은 계약직으로 근무"]],
      [["[근로형태]", "고용형태: 정규직", "[수습기간]", "입사 후 1년은 계약직으로 근무"]],
      [["[근무 위치]", "고용형태: 정규직", "[휴무 및 휴가]", "입사 후 1년은 계약직으로 근무"]],
      [["[채용공고]", "고용형태: 정규직", "[모집안내]", "입사 후 1년은 계약직으로 근무"]],
    ])("잘 알려진 칸 이름을 이어 붙인 표제도 칸 이름이다. 한 자리의 불일치는 전과 같이 ②다: %j", async (lines) => {
      const verdict = await judgeEmploymentOf(
        ["영업 담당자 채용", ...lines],
        [candidate("고용형태", "고용형태: 정규직", "정규직"), candidate("본문", "입사 후 1년은 계약직으로 근무", "계약직")],
      );

      expect(verdict.code).toBe("CONFLICT");
    });

    it.each([
      [["[모집분야] 영업", "[신입] 인턴", "[경력] 정규직"]],
      [["모집분야: 영업", "[신입] 인턴", "[경력] 정규직"]],
    ])("모집분야 안을 다시 '[신입]'·'[경력]'으로 나눈 글은 그 안의 두 형태를 견주지 않는다 (④): %j", async (lines) => {
      const verdict = await judgeEmploymentOf(
        ["2026년 하반기 직원 채용", ...lines, "[모집분야] 개발".startsWith(lines[0].slice(0, 1)) ? "[모집분야] 개발" : "모집분야: 개발", "고용형태: 정규직 (개발)"],
        [
          candidate("본문", "[신입] 인턴", "인턴"),
          candidate("본문", "[경력] 정규직", "정규직"),
          candidate("고용형태", "고용형태: 정규직 (개발)", "정규직"),
        ],
      );

      expect(verdict.code).toBe("NO_EVIDENCE");
      expect(verdict.reason).toBe(UNITS_REASON);
    });

    it("AI가 제목에서 형태 말만 옮겨도('정규직'), 그 말이 든 모집단위 줄을 제목 줄로 보지 않는다 (④ · #33 검토에서 찾음)", async () => {
      const verdict = await judgeEmploymentOf(
        ["2026년 정규직 공개채용", "[영업] 정규직", "[개발] 계약직"],
        [candidate("제목", "정규직", "정규직"), candidate("본문", "[영업] 정규직", "정규직"), candidate("본문", "[개발] 계약직", "계약직")],
      );

      expect(verdict.code).toBe("NO_EVIDENCE");
      expect(verdict.reason).toBe(UNITS_REASON);
    });

    it("제목 줄 없이 '[영업] 정규직'으로 시작하는 글의 첫 줄은 모집단위다 (④)", async () => {
      const verdict = await judgeEmploymentOf(
        ["[영업] 정규직", "[개발] 계약직"],
        [candidate("본문", "[영업] 정규직", "정규직"), candidate("본문", "[개발] 계약직", "계약직")],
      );

      expect(verdict.code).toBe("NO_EVIDENCE");
      expect(verdict.reason).toBe(UNITS_REASON);
    });

    it("기준 공고의 '모집분야:' 줄보다 앞에 목록에 없는 대괄호가 있어도, 두 번째 게시본의 '[영업]'과 같은 자리로 센다 (② · #33 검토에서 찾음)", async () => {
      // 대괄호 이름은 그 표기의 '모집분야:' 줄보다 뒤에 있을 때만 모집단위의 열쇠에 넣는다.
      const { verdict } = await judgePosting(
        {
          posting: ["직원 채용", "[인재상]", "도전하는 사람", "모집분야: 영업", "고용형태: 정규직 (영업)", "모집분야: 개발", "고용형태: 정규직 (개발)"].join("\n"),
          comparison: ["[영업]", "고용형태: 계약직 (영업)", "[개발]", "고용형태: 계약직 (개발)"].join("\n"),
          condition: "employment",
          asOf: AS_OF,
        },
        {
          ask: fakeAsk([
            candidate("고용형태", "고용형태: 정규직 (영업)", "정규직"),
            candidate("고용형태", "고용형태: 정규직 (개발)", "정규직"),
            { ...candidate("고용형태", "고용형태: 계약직 (영업)", "계약직"), source: "comparison" },
            { ...candidate("고용형태", "고용형태: 계약직 (개발)", "계약직"), source: "comparison" },
          ]),
        },
      );

      expect(verdict.code).toBe("CONFLICT");
    });

    it.each([
      [["[신입]", "모집분야: 영업", "고용형태: 인턴", "[경력]", "모집분야: 영업", "고용형태: 정규직"]],
      [["[신입]", "", "모집분야: 영업", "고용형태: 인턴", "", "[경력]", "", "모집분야: 영업", "고용형태: 정규직"]],
      [["[신입]", "모집분야: 영업", "고용형태: 인턴", "모집분야: 개발", "고용형태: 인턴 (개발)", "[경력]", "모집분야: 영업", "고용형태: 정규직"]],
    ])("대괄호 표제 바로 아래에 '모집분야:' 줄이 오면 그 대괄호가 바깥 모집단위다. 지우지 않는다 (④ · #33 검토에서 찾음): %j", async (lines) => {
      // '모집분야:' 줄에서 대괄호 이름을 지우게 했더니, '[신입]'과 '[경력]' 아래에 같은 '모집분야: 영업'을 적은 글에서
      // 두 형태가 같은 자리로 견주어져 틀린 ②가 났다. 표제가 '모집분야:' 줄 바로 앞에 있으면 그 이름을 그대로 둔다.
      const verdict = await judgeEmploymentOf(
        ["2026년 하반기 직원 채용", ...lines],
        [candidate("고용형태", "고용형태: 인턴", "인턴"), candidate("고용형태", "고용형태: 정규직", "정규직")],
      );

      expect(verdict.code).toBe("NO_EVIDENCE");
      expect(verdict.reason).toBe(UNITS_REASON);
    });

    it.each([
      [["[신입]", "모집인원: 3명", "모집분야: 영업", "고용형태: 인턴", "[경력]", "모집인원: 1명", "모집분야: 영업", "고용형태: 정규직"]],
      [["[신입] 영업 3명", "모집분야: 영업", "고용형태: 인턴", "[경력] 영업 1명", "모집분야: 영업", "고용형태: 정규직"]],
      [["[서울지점]", "근무지: 서울 강남구", "모집분야: 영업", "고용형태: 인턴", "[부산지점]", "근무지: 부산 해운대구", "모집분야: 영업", "고용형태: 정규직"]],
    ])("대괄호 표제와 '모집분야:' 줄 사이에 다른 줄이 있어도 두 자리의 형태를 견주지 않는다 (④ · #33 다섯 번째 검토): %j", async (lines) => {
      // 표제와 '모집분야:' 줄이 붙어 있는지로 가르던 것을 그만두었다. 대괄호 이름은 글의 첫 '모집분야:' 줄에서 한 번만 지운다.
      // 그래서 이름을 잃는 모집단위는 많아야 하나이고, 서로 다른 대괄호 아래의 같은 '모집분야: 영업'은 다른 자리로 남는다.
      const verdict = await judgeEmploymentOf(
        ["2026년 하반기 직원 채용", ...lines],
        [candidate("고용형태", "고용형태: 인턴", "인턴"), candidate("고용형태", "고용형태: 정규직", "정규직")],
      );

      expect(verdict.code).toBe("NO_EVIDENCE");
      expect(verdict.reason).toBe(UNITS_REASON);
    });

    it.each([
      [
        ["[신입]", "모집분야: 영업", "고용형태: 인턴", "[경력]", "모집분야: 영업", "고용형태: 정규직"],
        ["[경력]", "모집분야: 영업", "고용형태: 정규직", "[신입]", "모집분야: 영업", "고용형태: 인턴"],
      ],
      [
        ["[신입]", "모집분야: 영업", "고용형태: 인턴", "[경력]", "고용형태: 정규직"],
        ["[경력]", "모집분야: 영업", "고용형태: 정규직", "[신입]", "고용형태: 인턴"],
      ],
    ])("두 게시본이 같은 대괄호 모집단위를 다른 순서로 적어도, 서로 다른 자리의 형태를 견주지 않는다 (④ · CodeRabbit): %j", async (posting, comparison) => {
      // 대괄호 이름을 글의 첫 '모집분야:' 줄에서 늘 지우면, 게시본마다 첫 표제가 달라 '신입의 인턴'과 '경력의 정규직'이
      // 같은 자리(영업)로 묶여 틀린 ②가 난다. '모집분야:' 줄 뒤에도 대괄호 표제가 나오는 글에서는 지우지 않는다.
      const { verdict } = await judgePosting(
        { posting: ["직원 채용", ...posting].join("\n"), comparison: comparison.join("\n"), condition: "employment", asOf: AS_OF },
        {
          ask: fakeAsk([
            candidate("고용형태", "고용형태: 인턴", "인턴"),
            candidate("고용형태", "고용형태: 정규직", "정규직"),
            { ...candidate("고용형태", "고용형태: 정규직", "정규직"), source: "comparison" },
            { ...candidate("고용형태", "고용형태: 인턴", "인턴"), source: "comparison" },
          ]),
        },
      );

      expect(verdict.code).toBe("NO_EVIDENCE");
      expect(verdict.reason).toBe(UNITS_REASON);
    });

    it("AI가 '모집분야' 줄과 '고용형태' 줄을 한 인용으로 옮겨도 그 줄들이 적힌 모집단위로 읽는다 (④ · CodeRabbit)", async () => {
      // 여러 줄 인용을 한 줄에서만 찾으면 어느 모집단위에도 들지 않아, 엔진의 ②가 그대로 나온다.
      const verdict = await judgeEmploymentOf(
        ["2026년 하반기 직원 채용", "모집분야: 영업", "고용형태: 정규직", "모집분야: 개발", "고용형태: 계약직"],
        [candidate("고용형태", "모집분야: 영업\n고용형태: 정규직", "정규직"), candidate("고용형태", "모집분야: 개발\n고용형태: 계약직", "계약직")],
      );

      expect(verdict.code).toBe("NO_EVIDENCE");
      expect(verdict.reason).toBe(UNITS_REASON);
    });

    it("여러 줄 인용이 두 모집단위에 걸쳐 있으면 어느 한쪽의 표기로 세지 않는다 (틀린 ②를 내지 않는다)", async () => {
      const verdict = await judgeEmploymentOf(
        ["2026년 하반기 직원 채용", "모집분야: 영업", "고용형태: 정규직", "모집분야: 개발", "고용형태: 계약직"],
        [candidate("고용형태", "고용형태: 정규직\n모집분야: 개발", "정규직"), candidate("고용형태", "고용형태: 계약직", "계약직")],
      );

      expect(verdict.code).toBe("NO_EVIDENCE");
    });

    it("같은 줄이 서로 다른 자리에 되풀이돼도, 글에 없는 '모집분야와 대괄호의 짝'을 만들지 않는다 (④ · CodeRabbit)", async () => {
      // '고용형태: 정규직'은 (영업, 신입)과 (개발, 경력)에 적혀 있다. 모집분야 목록과 대괄호 목록을 따로 모아 곱하면
      // (개발, 신입)에도 정규직이 적힌 것으로 세어, 그 자리의 계약직과 어긋난다는 틀린 ②가 났다.
      const verdict = await judgeEmploymentOf(
        [
          "2026년 하반기 직원 채용",
          "모집분야: 영업",
          "[신입]",
          "고용형태: 정규직",
          "[경력]",
          "담당업무: 법인 영업",
          "모집분야: 개발",
          "[경력]",
          "고용형태: 정규직",
          "[신입]",
          "고용형태: 계약직",
        ],
        [candidate("고용형태", "고용형태: 정규직", "정규직"), candidate("고용형태", "고용형태: 계약직", "계약직")],
      );

      expect(verdict.code).toBe("NO_EVIDENCE");
      expect(verdict.reason).toBe(UNITS_REASON);
    });

    it("표의 행을 근무지 읽기와 고용형태 읽기가 둘 다 같은 이름으로 읽어도 한 자리다. 두 번째 게시본의 '[영업]'과 견준다 (② · CodeRabbit)", async () => {
      const { verdict } = await judgePosting(
        {
          posting: ["직원 채용", "모집분야 | 고용형태 | 근무지", "영업 | 정규직 | 서울 강남구", "개발 | 정규직 | 경기 성남시"].join("\n"),
          comparison: ["[영업] 계약직 (영업)", "[개발] 계약직 (개발)"].join("\n"),
          condition: "employment",
          asOf: AS_OF,
        },
        {
          ask: fakeAsk([
            candidate("고용형태", "영업 | 정규직 | 서울 강남구", "정규직"),
            candidate("고용형태", "개발 | 정규직 | 경기 성남시", "정규직"),
            { ...candidate("고용형태", "[영업] 계약직 (영업)", "계약직"), source: "comparison" },
            { ...candidate("고용형태", "[개발] 계약직 (개발)", "계약직"), source: "comparison" },
          ]),
        },
      );

      expect(verdict.code).toBe("CONFLICT");
    });

    it("두 번째 게시본의 대괄호 모집단위도 읽는다", async () => {
      const { verdict } = await judgePosting(
        {
          posting: ["직원 채용", "상세 내용은 채용 홈페이지 참고"].join("\n"),
          comparison: ["[영업]", "고용형태: 정규직", "[개발]", "고용형태: 계약직"].join("\n"),
          condition: "employment",
          asOf: AS_OF,
        },
        {
          ask: fakeAsk([
            { ...candidate("고용형태", "고용형태: 정규직", "정규직"), source: "comparison" },
            { ...candidate("고용형태", "고용형태: 계약직", "계약직"), source: "comparison" },
          ]),
        },
      );

      expect(verdict.code).toBe("NO_EVIDENCE");
      expect(verdict.reason).toBe(UNITS_REASON);
    });
  });

  it("고용형태 칸에 '무기계약직'만 적힌 공고는 ①이고 '무기계약직'이라고 적는다", async () => {
    const posting = ["시설관리원 채용", "고용형태", "무기계약직"].join("\n");
    const ask = fakeAsk([candidate("고용형태", "무기계약직", "무기계약직")]);

    const { verdict } = await judgePosting({ posting, condition: "employment", asOf: AS_OF }, { ask });

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.reason).toContain("고용형태는 무기계약직입니다.");
  });

  it("고용형태 칸에 '비정규직'만 적힌 공고는 ④가 아니라 ①이다 (실제 공고에서 ④가 나오던 모양)", async () => {
    const posting = ["연수연구원 채용", "고용형태", "비정규직"].join("\n");
    const ask = fakeAsk([candidate("고용형태", "비정규직", "비정규직")]);

    const { verdict, dropped } = await judgePosting({ posting, condition: "employment", asOf: AS_OF }, { ask });

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.reason).toContain("고용형태는 비정규직입니다.");
    expect(dropped).toEqual([]);
  });

  it("한 문장의 '정규직, 계약직'을 AI가 두 후보로 나눠 답하면 ② 불일치가 아니라 ④ 근거 부족이다", async () => {
    const posting = "사무 보조 채용\n고용형태: 정규직, 계약직";
    const ask = fakeAsk([
      candidate("고용형태", "고용형태: 정규직, 계약직", "정규직"),
      candidate("고용형태", "고용형태: 정규직, 계약직", "계약직"),
    ]);

    const { verdict } = await judgePosting({ posting, condition: "employment", asOf: AS_OF }, { ask });

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.questions).toEqual([
      "고용형태가 정규직, 계약직으로 적혀 있는데, 제가 지원하는 자리는 어느 쪽인가요?",
    ]);
    // 같은 문장은 근거에 한 번만 나온다.
    expect(verdict.evidence.map((item) => item.text)).toEqual(["고용형태: 정규직, 계약직"]);
  });

  it("AI가 실패하면 ④ 근거 부족이고 고용형태를 묻는다", async () => {
    const ask = vi.fn<AskModel>(async () => {
      throw new Error("AI API 오류: 500");
    });

    const result = await judgePosting({ posting: JOB, condition: "employment", asOf: AS_OF }, { ask });

    expect(result.aiFailed).toBe(true);
    expect(result.verdict.condition).toBe("employment");
    expect(result.verdict.questions).toEqual(["고용형태는 정규직인가요, 계약직이나 인턴인가요?"]);
  });
});

describe("공고 판정 — 여러 곳을 적은 문장과 다른 문장의 불일치 (검토에서 찾음)", () => {
  const title = { source: "posting", where: "제목", text: "[경기 화성시] 품질관리 담당", sido: "경기", sigungu: "화성시", vague: "" };
  const place = { source: "posting", where: "근무지", text: "근무지: 경기 성남시 분당구", sido: "경기", sigungu: "성남시 분당구", vague: "" };
  const listText = "배치 가능 지역: 서울, 부산";
  const list = (sido: string) => ({ source: "posting", where: "본문", text: listText, sido, sigungu: "", vague: "" });

  it("여러 곳을 적은 문장이 있어도, 다른 두 문장이 서로 어긋나면 ② 불일치다", async () => {
    const posting = [title.text, place.text, listText].join("\n");
    const ask = fakeAsk([title, place, list("서울"), list("부산")]);

    const { verdict } = await judgePosting({ posting, condition: "location", asOf: AS_OF }, { ask });

    expect(verdict.code).toBe("CONFLICT");
    expect(verdict.reason).toContain("제목은 '경기 화성시', 근무지는 '경기 성남시 분당구'");
    // 불일치의 근거는 어긋난 두 문장이다. 여러 곳을 적은 문장은 넣지 않는다.
    expect(verdict.evidence.map((item) => item.text)).toEqual([title.text, place.text]);
  });

  it("다른 문장들이 서로 맞으면 여러 곳을 적은 문장 때문에 ④다", async () => {
    const same = { ...title, text: "[경기 성남시] 품질관리 담당", sigungu: "성남시" };
    const posting = [same.text, place.text, listText].join("\n");
    const ask = fakeAsk([same, place, list("서울"), list("부산")]);

    const { verdict } = await judgePosting({ posting, condition: "location", asOf: AS_OF }, { ask });

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toContain("지역이 여러 곳 적혀 있습니다(서울, 부산)");
  });

  it("제목의 지역이 근무지에 나열된 곳 어디와도 다르면 ② 불일치다 (11-21 통화에서 정함)", async () => {
    // 제목 [대구], 근무지 '서울 또는 부산'. 제목의 대구는 근무지 어느 곳과도 겹치지 않는다.
    const head = { source: "posting", where: "제목", text: "[대구] 영업직 채용", sido: "대구", sigungu: "", vague: "" };
    const text = "근무지: 서울 또는 부산";
    const ask = fakeAsk([
      head,
      { source: "posting", where: "근무지", text, sido: "서울", sigungu: "", vague: "" },
      { source: "posting", where: "근무지", text, sido: "부산", sigungu: "", vague: "" },
    ]);

    const { verdict } = await judgePosting(
      { posting: [head.text, text].join("\n"), condition: "location", asOf: AS_OF },
      { ask },
    );

    expect(verdict.code).toBe("CONFLICT");
    expect(verdict.reason).toBe(
      "제목은 '대구'인데, 근무지에는 서울, 부산만 적혀 있습니다. 공고 안에서 근무지 표기가 서로 다릅니다.",
    );
    expect(verdict.evidence.map((item) => item.text)).toEqual([head.text, text]);
    expect(verdict.questions).toEqual([
      "제목은 대구, 근무지는 서울, 부산으로 되어 있는데, 실제로 일하는 곳은 어디인가요?",
    ]);
  });
});

describe("공고 판정 — AI가 근무지 줄의 앞부분만 옮긴 경우 (검토에서 찾음. 11-22)", () => {
  // AI가 옮긴 글은 원문에 글자 그대로 있으면 받는다. 그래서 '근무지: 서울, 부산, 대구' 줄에서 '근무지: 서울, 부산'까지만 옮길 수 있다.
  // '다른 지역도 적혀 있는지'를 옮긴 글에서만 찾으면 줄의 뒷부분을 놓친다. 원문의 줄 전체에서 찾는다.
  const GANGNAM_HQ: CompanyFact = { ...HQ, value: "서울특별시 강남구 ○○로 1" };
  const place = (where: string, text: string, sido: string, sigungu = "") => ({ source: "posting", where, text, sido, sigungu, vague: "" });
  const judgeWith = async (lines: string[], candidates: unknown[], facts: CompanyFact[] = []) =>
    (await judgePosting({ posting: lines.join("\n"), condition: "location", facts, asOf: AS_OF }, { ask: fakeAsk(candidates) })).verdict;

  it("같은 줄의 교육 장소를 별개 근무지 인용에 붙이지 않는다", async () => {
    const quote = "근무지: 서울 강남구 지점 및 본사";
    const verdict = await judgeWith([`${quote}. 교육은 서울 강남구 본사에서 진행합니다.`], [
      { ...place("근무지", quote, "서울", "강남구"), vague: "본사" },
    ]);
    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.headline).toBe("근무지를 확인해야 해요");
  });

  it.each([
    ["근무지: 서울 강남구 본사", true],
    ["근무지: 서울 강남구 본사(주 2회 또는 3회 출근)", true],
    ["근무지: 서울 강남구 지점 또는 본사", false],
    ["근무지: 서울 강남구 지점 / 본사", false],
  ] as const)("한 줄의 지역과 본사가 별도 인용이어도 원문의 근무지를 따른다 (%s)", async (line, combined) => {
    const verdict = await judgeWith([line], [
      place("근무지", "서울 강남구", "서울", "강남구"),
      { ...place("근무지", "본사", ""), vague: "본사" },
    ]);
    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.headline?.includes("서울 강남구 본사")).toBe(combined);
    expect(verdict.evidence.map(({ text }) => text)).toEqual(["서울 강남구", "본사"]);
  });

  it.each([
    ["근무지: 서울 강남구 / 상세 근무지: 서울특별시 강남구 본사", true],
    ["근무지: 서울 강남구 / 상세 근무지: 서울특별시 강남구 본사 / 근무시간: 9시", true],
    ["근무지: 서울 강남구 / 상세 근무지: 서울특별시 강남구 본사 / 근무시간: 9시 또는 10시", true],
    ["근무지: 서울 강남구 / 상세 근무지: 서울특별시 강남구 본사 / 부산 지점", false],
    ["근무지: 서울 강남구 / 상세 근무지: 서울특별시 강남구 본사 / 근무시간: 9시 / 대체 근무지: 부산", false],
    ["근무지: 서울 강남구\n상세 근무지: 서울특별시 강남구 본사", false],
    ["근무지: 서울 강남구 지점 / 상세 근무지: 서울특별시 강남구 본사", false],
    ["근무지: 서울 강남구 / 상세 근무지: 서울특별시 강남구 본사 또는 지점", false],
  ] as const)("지역과 상세 근무지를 따로 인용해도 원문에서 같은 본사인지 확인한다 (%s)", async (line, combined) => {
    const first = line.split(/ \/ |\n/)[0];
    const detail = "상세 근무지: 서울특별시 강남구 본사";
    const verdict = await judgeWith(["가상기업 직원 채용", line], [
      place("근무지", first, "서울", "강남구"),
      { ...place("근무지", detail, "서울특별시", "강남구"), vague: "본사" },
    ]);
    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.headline?.includes("서울 강남구 본사")).toBe(combined);
    expect(verdict.questions[0].includes("공고에 적힌 본사는 서울 강남구에 있나요?")).toBe(combined);
    expect([...new Set(verdict.evidence.map((item) => item.text))]).toEqual([first, detail]);
  });

  it("제목 [대구], 근무지 줄 '서울, 부산, 대구'에서 AI가 '서울, 부산'까지만 옮겨도 ②를 내지 않는다", async () => {
    const head = "[대구] 영업관리 채용";
    const verdict = await judgeWith(
      [head, "근무지: 서울, 부산, 대구"],
      [place("제목", head, "대구"), place("근무지", "근무지: 서울, 부산", "서울"), place("근무지", "근무지: 서울, 부산", "부산")],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
  });

  it("제목 [부산], 근무지 줄 '서울 강남구 또는 부산 해운대구'에서 AI가 '서울 강남구'까지만 옮겨도 ②를 내지 않는다", async () => {
    const head = "[부산] 영업관리 채용";
    const verdict = await judgeWith(
      [head, "근무지: 서울 강남구 또는 부산 해운대구"],
      [place("제목", head, "부산"), place("근무지", "근무지: 서울 강남구", "서울", "강남구")],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toContain("다른 문장의 지역(부산)도 함께 적혀 있습니다");
  });

  it("근무지 줄 '서울 강남구, 부산 해운대구'에서 AI가 '서울 강남구'까지만 옮겨도 공식 주소로 ①을 내지 않는다", async () => {
    const verdict = await judgeWith(
      ["생산직 모집", "근무지: 서울 강남구, 부산 해운대구"],
      [place("근무지", "근무지: 서울 강남구", "서울", "강남구")],
      [GANGNAM_HQ],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toContain("시·도 이름이 여러 개 적혀 있습니다(서울, 부산)");
  });

  it("근무지 줄 '서울 강남구 또는 송파구'에서 AI가 '서울 강남구'까지만 옮겨도 공식 주소로 ①을 내지 않는다", async () => {
    const verdict = await judgeWith(
      ["생산직 모집", "근무지: 서울 강남구 또는 송파구"],
      [place("근무지", "근무지: 서울 강남구", "서울", "강남구")],
      [GANGNAM_HQ],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toContain("시·군·구 이름이 여러 개 적혀 있습니다(강남구, 송파구)");
  });

  it("한 줄에 두 문장이 있고 AI가 근무지 문장만 옮겼으면, 앞 문장의 교육 장소는 세지 않는다 (① · 실제 AI 호출에서 찾음)", async () => {
    // 줄 전체에서 찾으면 '교육은 서울 강남구 교육센터에서 진행합니다.'의 서울까지 세어 ④가 된다. 옮긴 글이 든 문장에서만 찾는다.
    const BUSAN_HQ: CompanyFact = { ...HQ, value: "부산광역시 남구 ○○로 40" };
    const verdict = await judgeWith(
      ["체험형 인턴 채용", "교육은 서울 강남구 교육센터에서 진행합니다. 이후 부산 남구 본사에서 근무합니다."],
      [place("본문", "이후 부산 남구 본사에서 근무합니다.", "부산", "남구")],
      [BUSAN_HQ],
    );

    expect(verdict.code).toBe("CONFIRMED");
  });

  it("번호를 붙인 줄('1. 근무지: 서울, 부산, 대구')에서 앞부분만 옮겨도 문장 끝까지 본다 (④)", async () => {
    const head = "[대구] 영업관리 채용";
    const verdict = await judgeWith(
      [head, "1. 근무지: 서울, 부산, 대구"],
      [place("제목", head, "대구"), place("근무지", "근무지: 서울, 부산", "서울"), place("근무지", "근무지: 서울, 부산", "부산")],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
  });

  it("복리후생란에 같은 인용이 반복되면 근무지 줄에서 목록 끝까지 읽는다", async () => {
    const rows = ["근무지: 서울 강남구 또는 송파구", "복리후생: 근무지: 서울 강남구 인근 식당 할인"];
    const verdict = await judgeWith(rows, [place("근무지", "근무지: 서울 강남구", "서울", "강남구")], [GANGNAM_HQ]);
    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toContain("송파구");
  });

  it.each([
    "근무지: 서울 강남구. 서울 강남구 또는 송파구에서 근무합니다.",
    "근무지: 서울 강남구. 송파구 또는 서울 강남구에서 근무합니다.",
    "근무지: 송파구 또는 서울 강남구. 서울 강남구에서 근무합니다.",
  ])("같은 지명을 인용한 근무지 문장 모두에서 다른 근무지도 찾는다 (%s)", async (workplace) => {
    const row = workplace + " 교육은 서울 강남구 또는 마포구에서 진행합니다.";
    const verdict = await judgeWith([row], [place("근무지", "서울 강남구", "서울", "강남구")], [GANGNAM_HQ]);
    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toContain("송파구");
    expect(verdict.reason).not.toContain("마포구");
  });

  it.each([
    "교육 장소(근무지 아님): 서울 강남구 또는 마포구.",
    "서울 강남구 근무지 배정 전 교육은 서울 강남구 또는 마포구에서 진행합니다.",
  ])("반복 인용에서 교육 장소를 실제 근무지에 더하지 않는다 (%s)", async (education) => {
    const row = education + " 근무지: 서울 강남구.";
    const verdict = await judgeWith([row], [place("근무지", "서울 강남구", "서울", "강남구")], [GANGNAM_HQ]);
    expect(verdict.code).toBe("CONFIRMED");
  });

  it.each([
    "근무 예정 지역: 서울 강남구 또는 송파구. 근무 예정 지역: 서울 강남구.",
    "배치 예정지: 서울 강남구 또는 송파구. 면접: 서울 강남구.",
    "배치: 서울 강남구 또는 송파구. 면접: 서울 강남구.",
    "교육 후 서울 강남구 또는 송파구에서 근무합니다. 근무지: 서울 강남구.",
    "교육 수료 후 근무지 배치: 서울 강남구 또는 송파구. 교육 장소: 서울 강남구 본사.",
    "근무지(연수 후 배치): 서울 강남구 또는 송파구. 면접 장소: 서울 강남구.",
    "신입 연수 후 근무지 결정 예정 지역은 서울 강남구 또는 송파구. 교육 장소: 서울 강남구.",
    "서울 강남구 또는 송파구로 근무지 배정 예정. 근무지: 서울 강남구.",
    "근무지: 서울 송파구(본사), 서울 강남구.",
    "근무지: 서울 강남구, 서울 송파구(주차 제외).",
  ])("실제 배치 지역과 지점 설명을 보존한다 (%s)", async (row) => {
    const verdict = await judgeWith([row], [place("근무지", "서울 강남구", "서울", "강남구")], [GANGNAM_HQ]);
    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toContain("송파구");
  });

  it.each([
    "근무예정지: 서울 송파구(제외), 서울 강남구",
    "근무예정지: 서울 강남구, 서울 송파구 (제외)",
    "근무예정지: 부산 해운대구(제외), 서울 강남구",
    "근무예정지: 서울 강남구, 부산(제외)",
    "근무지: 서울 강남구, 의료기구 및 사무가구 관리",
  ])("제외한 지역과 물품은 근무지 수에 넣지 않는다 (%s)", async (row) => {
    const verdict = await judgeWith([row], [place("근무지", "서울 강남구", "서울", "강남구")], [GANGNAM_HQ]);
    expect(verdict.code).toBe("CONFIRMED");
  });

  it("다른 시·도에 같은 이름의 구가 있어도 제외된 주소로 확정하지 않는다", async () => {
    const row = "근무예정지: 서울 중구(제외), 부산 중구";
    const verdict = await judgeWith([row], [place("근무지", "서울 중구", "서울", "중구")], [{ ...HQ, value: "서울특별시 중구" }]);
    expect(verdict.code).toBe("NO_EVIDENCE");
  });

  it("AI가 제외한 지역만 옮겨도 그 주소로 근무지를 확정하지 않는다", async () => {
    const row = "근무예정지: 서울 강남구(제외), 서울 송파구";
    const verdict = await judgeWith([row], [place("근무지", "서울 강남구", "서울", "강남구")], [GANGNAM_HQ]);
    expect(verdict.code).toBe("NO_EVIDENCE");
  });

  it.each([
    "- 근무지: 송파구 또는 서울 강남구",
    "[근무지] 송파구 또는 서울 강남구",
    "· 근무지: 송파구 또는 서울 강남구",
    "■ 근무 위치: 송파구 또는 서울 강남구",
    "1. 근무장소 : 송파구 또는 서울 강남구",
    "○ 송파구 또는 서울 강남구에서 근무합니다.",
    "근무예정지: 송파구 또는 서울 강남구",
    "ㅇ 근무지: 송파구 또는 서울 강남구",
    "가. 근무 예정 지역: 송파구 또는 서울 강남구",
    "① 근무지: 송파구 또는 서울 강남구",
    "▪ 배치 예정지: 송파구 또는 서울 강남구",
  ])("줄 앞에 글머리표나 칸 이름이 붙어 있어도 나열의 첫 지명을 읽는다 (%s) (#39 검토)", async (row) => {
    const verdict = await judgeWith([row], [place("근무지", "서울 강남구", "서울", "강남구")], [GANGNAM_HQ]);

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toContain("송파구");
  });

  it.each([
    ["근무지는 송파구 또는 서울 강남구입니다.", "송파구"],
    ["근무 장소는 서울 송파구 또는 서울 강남구입니다.", "송파구"],
    ["합격자는 송파구 또는 서울 강남구에서 근무합니다.", "송파구"],
    ["입사 후에는 서울 송파구 본사와 서울 강남구 지사에서 근무하게 됩니다.", "송파구"],
    ["근무지는 서울특별시 송파구 혹은 서울 강남구입니다.", "송파구"],
    // 칸 이름 뒤에 조사가 붙은 것은 쉼표·빗금으로 이어도 읽는다 ('근무지: 송파구, 서울 강남구'와 같다)
    ["근무지는 송파구, 서울 강남구입니다.", "송파구"],
    ["근무 장소는 서울 송파구 / 서울 강남구", "송파구"],
    ["근무 예정지는 송파구·서울 강남구입니다.", "송파구"],
  ])("첫 지명 앞에 다른 말이 붙어 있어도 나열의 첫 지명을 읽는다 (%s) (#39 세 번째 검토)", async (row, other) => {
    const verdict = await judgeWith([row], [place("근무지", "서울 강남구", "서울", "강남구")], [GANGNAM_HQ]);

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toContain(other);
  });

  it("첫 지명 앞에 시·도와 시 이름이 붙어 있으면 함께 읽는다 ('근무지는 경기 수원시 영통구 또는 경기 성남시 분당구')", async () => {
    const row = "근무지는 경기 수원시 영통구 또는 경기 성남시 분당구입니다.";
    const verdict = await judgeWith([row], [place("근무지", "경기 성남시 분당구", "경기", "성남시 분당구")], [HQ]);

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toContain("영통구");
  });

  it.each([
    // 쉼표와 빗금은 칸과 칸을 나누기도 한다. 그 앞의 지명은 다른 칸의 것일 수 있어 읽지 않는다.
    "면접 장소는 서울 송파구, 근무지는 서울 강남구입니다.",
    "본사: 서울 송파구 / 근무지: 서울 강남구",
    // 지명이 아닌 말로 끝나는 앞부분
    "주요 업무는 비용 청구 및 정산이며 근무지는 서울 강남구입니다.",
    "근무지: 서울 강남구, 직군: 개발",
    "근무지: 서울 강남구 / 제품군 및 고객군 분석 업무",
    "근무지: 서울 강남구 / 담당업무: 임상연구 및 시장연구",
    "근무지는 서울 강남구입니다, 지원자격은 무관.",
    // '군'으로 끝나는 보통 낱말 (#39 네 번째 검토)
    "합격자는 서울 강남구 보건소에서 고위험군 및 취약계층 방문 상담을 맡습니다.",
    "서울 강남구 보건소에서 환자군 및 대조군 자료를 관리합니다.",
    "고위험군 및 취약계층 상담 업무를 맡습니다. 근무지는 서울 강남구입니다.",
    // 나열의 짝이 지명이 아니면 끝에서부터 읽지 않는다
    "지원 서류는 서울 송파구 또는 온라인으로 접수하며 근무지는 서울 강남구입니다.",
  ])("나열의 첫 지명이 아닌 말은 지명으로 읽지 않는다. 전과 같이 ①이다 (%s)", async (row) => {
    const verdict = await judgeWith([row], [place("근무지", "서울 강남구", "서울", "강남구")], [GANGNAM_HQ]);

    expect(verdict.code).toBe("CONFIRMED");
  });

  it.each([
    "- 근무지: 서울 강남구 (본사), 주 5일 근무",
    "[근무지] 서울 강남구, 지하철역 도보 5분",
  ])("글머리표나 칸 이름이 붙은 한 곳짜리 근무지는 전과 같이 ①이다 (%s)", async (row) => {
    const verdict = await judgeWith([row], [place("근무지", "서울 강남구", "서울", "강남구")], [GANGNAM_HQ]);

    expect(verdict.code).toBe("CONFIRMED");
  });

  it("시를 생략하고 분당구만 옮긴 근무지는 같은 분당구를 두 번 세지 않는다", async () => {
    const row = "근무지: 경기 성남시 분당구 (판교), 주 5일 근무.";
    const verdict = await judgeWith([row], [place("근무지", "경기 성남시 분당구", "경기", "분당구")],
      [{ ...HQ, value: "경기도 성남시 분당구" }]);
    expect(verdict.code).toBe("CONFIRMED");
  });

  it("한 줄의 교육 문장과 근무지 문장에 같은 지명이 나오면 근무지 문장을 읽는다", async () => {
    const row = "교육은 서울에서 진행 후 부산 남구 교육장으로 이동합니다. 근무지는 부산 남구입니다.";
    const verdict = await judgeWith([row], [place("근무지", "부산 남구", "부산", "남구")], [{ ...HQ, value: "부산광역시 남구" }]);
    expect(verdict.code).toBe("CONFIRMED");
  });

  it("줄 전체를 옮긴 한 곳짜리 근무지는 전과 같이 공식 주소로 ①이다", async () => {
    const verdict = await judgeWith(
      ["생산직 모집", "근무지: 서울 강남구 테헤란로 1", "복리후생: 부산 해운대 휴양소 운영"],
      [place("근무지", "근무지: 서울 강남구 테헤란로 1", "서울", "강남구")],
      [GANGNAM_HQ],
    );

    expect(verdict.code).toBe("CONFIRMED");
  });
});

describe("공고 판정 — 같은 시·도의 여러 구를 적은 문장을 AI가 한 곳으로만 답한 경우 (검토에서 찾음. 11-22)", () => {
  // 시·도 이름이 하나뿐이어도 '서울 강남구 또는 송파구'는 두 곳이다. AI가 강남구만 답하고 공식 주소가 강남구이면 ①이 나왔다.
  const GANGNAM_HQ: CompanyFact = { ...HQ, value: "서울특별시 강남구 ○○로 1" };
  const judgeWith = async (text: string, sigungu: string, facts: CompanyFact[] = [GANGNAM_HQ], sido = "서울") =>
    (
      await judgePosting(
        { posting: ["생산직 모집", text].join("\n"), condition: "location", facts, asOf: AS_OF },
        { ask: fakeAsk([{ source: "posting", where: "근무지", text, sido, sigungu, vague: "" }]) },
      )
    ).verdict;

  it.each([
    ["근무지: 서울 강남구 또는 송파구", "강남구, 송파구"],
    ["근무지: 서울 강남구 또는 송파구 또는 강동구", "강남구, 송파구, 강동구"],
    ["근무지: 서울 강남구, 서초구, 송파구 일대", "강남구, 서초구, 송파구"],
    ["근무지: 서울 강남구 및 서울 송파구", "강남구, 송파구"],
    ["근무지: 서울 강남구/송파구", "강남구, 송파구"],
  ])("'%s'에서 강남구만 답해도 ①을 내지 않고 ④다", async (text, written) => {
    const verdict = await judgeWith(text, "강남구");

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toBe(
      `공고의 근무지 문장에 시·군·구 이름이 여러 개 적혀 있습니다(${written}). 일하는 곳이 한 곳인지 확인할 수 없어 확정하지 않았습니다. 아래 문장을 직접 확인해 주세요.`,
    );
    expect(verdict.questions).toEqual([`근무지 문장에 적힌 ${written} 가운데 실제로 일하는 곳은 어디인가요?`]);
    expect(verdict.evidence.map((item) => item.kind)).toEqual(["posting", "official"]);
  });

  it.each([
    ["근무지: 서울 강남구 또는 송파구에서 근무합니다", "강남구, 송파구"],
    ["근무지: 서울 강남구 또는 송파구로 배치됩니다", "강남구, 송파구"],
    ["근무지: 서울 강남구, 송파구의 매장", "강남구, 송파구"],
  ])("나열된 구 이름 뒤에 조사가 붙어 있어도 읽는다: '%s' (④ · CodeRabbit)", async (text, written) => {
    const verdict = await judgeWith(text, "강남구");

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toContain(`시·군·구 이름이 여러 개 적혀 있습니다(${written})`);
  });

  it.each([
    ["근무지: 서울 강남구와 송파구", "강남구, 송파구"],
    ["근무지: 서울 강남구와 서울 송파구에서 근무", "강남구, 송파구"],
    ["근무지: 서울 강남구 본사와 송파구 지사", "강남구, 송파구"],
    ["근무지: 서울 강남구 그리고 송파구", "강남구, 송파구"],
  ])("'와'·'그리고'로 이은 구 이름도 읽는다: '%s' (④ · CodeRabbit)", async (text, written) => {
    const verdict = await judgeWith(text, "강남구");

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toContain(`시·군·구 이름이 여러 개 적혀 있습니다(${written})`);
  });

  it.each([
    ["근무지: 서울 강남구(본사)와 송파구(지사)", "강남구, 송파구"],
    ["근무지: 서울 강남구 (본사)와 서울 송파구 (지사)", "강남구, 송파구"],
  ])("괄호로 끝난 구 이름 뒤의 '와'도 나열하는 말이다: '%s' (④ · CodeRabbit)", async (text, written) => {
    const verdict = await judgeWith(text, "강남구");

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toContain(`시·군·구 이름이 여러 개 적혀 있습니다(${written})`);
  });

  it.each([
    ["근무지: 대전 유성구 (대학과 공동연구 진행)", "유성구", "대전", "대전광역시 유성구 ○○로 1"],
    ["근무지: 서울 강남구 / 업무: 보험금 지급과 청구 심사", "강남구", "서울", "서울특별시 강남구 ○○로 1"],
    ["근무지: 서울 강남구 (고객사와 공동구 점검)", "강남구", "서울", "서울특별시 강남구 ○○로 1"],
  ])("낱말 끝의 '과'·'와'는 나열하는 말이 아니다: '%s' (① · #33 일곱 번째 검토)", async (text, sigungu, sido, address) => {
    expect((await judgeWith(text, sigungu, [{ ...HQ, value: address }], sido)).code).toBe("CONFIRMED");
  });

  it.each([
    "근무지: 서울 강남구 (사내 야구와 축구 동호회 운영)",
    "근무지: 서울 강남구, 고객과 친구처럼 지내는 매장",
    "근무지: 서울 강남구 (성과와 연구 실적에 따라 배치)",
  ])("'와'·'과' 뒤의 다른 말은 구 이름이 아니다: '%s' (①)", async (text) => {
    expect((await judgeWith(text, "강남구")).code).toBe("CONFIRMED");
  });

  it.each([
    "근무지: 서울 강남구, 본사 인근 지구에서 근무",
    "근무지: 서울 강남구, 필요한 도구는 지급",
  ])("조사가 붙은 다른 말은 구 이름이 아니다: '%s' (①)", async (text) => {
    expect((await judgeWith(text, "강남구")).code).toBe("CONFIRMED");
  });

  it("도 이름이나 구를 생략한 수원시도 목록에 든다", async () => {
    const verdict = await judgeWith("근무지: 경기 성남시 분당구 또는 수원시", "성남시 분당구", [HQ], "경기");
    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toContain("분당구, 수원시");
  });

  it("'경기 성남시 분당구 또는 경기 성남시 수정구'에서 분당구만 답해도 ④다", async () => {
    const verdict = await judgeWith("근무지: 경기 성남시 분당구 또는 경기 성남시 수정구", "성남시 분당구", [HQ], "경기");

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toContain("시·군·구 이름이 여러 개 적혀 있습니다(분당구, 수정구)");
  });

  it.each([
    ["근무지: 서울 강남구 테헤란로 152, 5층"],
    ["근무지: 서울 강남구 역삼동 (역삼역 3번 출구, 도보 5분)"],
    ["근무지: 서울 강남구 (2호선 강남역, 신분당선 강남역 인근)"],
    ["근무지: 서울 강남구, 주 5일 근무"],
    ["근무지: 서울 강남구 및 인근 지역"],
    ["근무지: 서울 강남구, 필요시 재택근무"],
    ["근무지: 서울 강남구, 희망시 재택 가능"],
    ["근무지: 서울 강남구, 출장시 숙박 지원"],
    ["근무지: 서울 강남구 / 발령시 변경될 수 있음"],
    ["근무지: 서울 강남구, 합격시 개별 안내"],
  ])("주소 한 곳만 적힌 '%s'는 전과 같이 ①이다", async (text) => {
    expect((await judgeWith(text, "강남구")).code).toBe("CONFIRMED");
  });

  it.each([
    ["근무지: 경기 성남시 분당구 또는 수원시 영통구", "분당구, 영통구"],
    ["근무지: 경기 성남시 분당구 또는 경기 수원시", "분당구, 수원시"],
  ])("'%s'처럼 시 이름 뒤에 구가 오거나 앞에 시·도가 붙어 있으면 다른 곳으로 센다 (④)", async (text, written) => {
    const verdict = await judgeWith(text, "성남시 분당구", [HQ], "경기");

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toContain(`시·군·구 이름이 여러 개 적혀 있습니다(${written})`);
  });

  it("시와 구를 이어 적은 한 곳('경기 성남시 분당구')은 전과 같이 ①이다", async () => {
    expect((await judgeWith("근무지: 경기 성남시 분당구 판교역로 1", "성남시 분당구", [HQ], "경기")).code).toBe("CONFIRMED");
  });
});

describe("공고 판정 — 여러 곳을 적은 문장을 AI가 한 곳으로만 답한 경우 (검토에서 찾음)", () => {
  // 지시문은 지역마다 후보를 내라고 하지만, AI가 첫 지역 하나만 답할 수 있다.
  // 그래서 AI가 준 값과 상관없이, 문장에 시·도 이름이 둘 이상 적혀 있는지를 코드가 글자로 본다.
  const GANGNAM_HQ: CompanyFact = { ...HQ, value: "서울특별시 강남구 ○○로 1" };

  it("첫 지역이 공식 본사와 같아도 ①을 내지 않고 ④다", async () => {
    const text = "근무지: 서울 강남구, 부산 해운대구";
    const ask = fakeAsk([{ source: "posting", where: "근무지", text, sido: "서울", sigungu: "강남구", vague: "" }]);

    const { verdict } = await judgePosting(
      { posting: ["생산직 모집", text].join("\n"), condition: "location", facts: [GANGNAM_HQ], asOf: AS_OF },
      { ask },
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toBe(
      "공고의 근무지 문장에 시·도 이름이 여러 개 적혀 있습니다(서울, 부산). 일하는 곳이 한 곳인지 확인할 수 없어 확정하지 않았습니다. 아래 문장을 직접 확인해 주세요.",
    );
    expect(verdict.questions).toEqual(["근무지 문장에 적힌 서울, 부산 가운데 실제로 일하는 곳은 어디인가요?"]);
    // 무엇과 견주다 멈췄는지 보이게, 공식 주소도 근거에 남긴다.
    expect(verdict.evidence.map((item) => item.kind)).toEqual(["posting", "official"]);
  });

  it("AI가 값을 비워 두어도 문장에 시·도가 둘이면 여러 곳으로 본다", async () => {
    const text = "인천,부산,강원";
    const ask = fakeAsk([{ source: "posting", where: "근무지", text, sido: "", sigungu: "", vague: "" }]);

    const { verdict } = await judgePosting(
      { posting: ["체험형인턴 채용", "근무지", text].join("\n"), condition: "location", asOf: AS_OF },
      { ask },
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toContain("시·도 이름이 여러 개 적혀 있습니다(인천, 부산, 강원)");
  });

  it("같은 시·도를 두 번 적은 문장은 한 곳이다", async () => {
    const text = "근무지: 서울특별시 강남구 (서울 본사)";
    const ask = fakeAsk([{ source: "posting", where: "근무지", text, sido: "서울특별시", sigungu: "강남구", vague: "본사" }]);

    const { verdict } = await judgePosting(
      { posting: text, condition: "location", facts: [GANGNAM_HQ], asOf: AS_OF },
      { ask },
    );

    expect(verdict.code).toBe("CONFIRMED");
  });

  it("회사 이름에 붙은 시·도 글자는 지역으로 세지 않는다", async () => {
    const text = "근무지: 서울가나다병원 본원 (경기 고양시 일산동구)";
    const ask = fakeAsk([{ source: "posting", where: "근무지", text, sido: "경기", sigungu: "고양시 일산동구", vague: "" }]);

    const { verdict } = await judgePosting({ posting: text, condition: "location", asOf: AS_OF }, { ask });

    expect(verdict.reason).toContain("확인된 공식 주소가 없어 공고의 근무지를 대조하지 못했습니다.");
  });

  it("'경기도 광주시'는 한 곳이다 ('광주시'는 시·도 이름이 아니다)", async () => {
    const text = "근무지: 경기도 광주시 초월읍";
    const ask = fakeAsk([{ source: "posting", where: "근무지", text, sido: "경기도", sigungu: "광주시", vague: "" }]);

    const { verdict } = await judgePosting({ posting: text, condition: "location", asOf: AS_OF }, { ask });

    expect(verdict.reason).toContain("확인된 공식 주소가 없어 공고의 근무지를 대조하지 못했습니다.");
  });
});

describe("문장에 적힌 시·도 찾기 (검토에서 찾은 경우들)", () => {
  it.each([
    ["인천,부산,강원", ["인천", "부산", "강원"]],
    ["근무지: 서울, 광주", ["서울", "광주"]],
    ["근무지: 서울과 부산 해운대구", ["서울", "부산"]],
    ["서울이나 부산에서 근무", ["서울", "부산"]],
    ["근무지: 부산 해운대구 (서울 아님)", ["부산", "서울"]],
    // '경기 광주'만 경기도 광주시를 줄여 쓴 것으로 본다. 광주광역시라고 적었거나 조사·쉼표로 나눠 적었으면 두 곳이다.
    ["근무지: 경기, 광주광역시 광산구", ["경기", "광주광역시"]],
    ["근무지: 경기와 광주 광산구", ["경기", "광주"]],
    ["근무지: 경기, 광주 광산구", ["경기", "광주"]],
    ["근무지: 경기도 광주광역시", ["경기도", "광주광역시"]],
    // 한 곳인 경우
    ["근무지: 경기 광주 오포읍", ["경기"]],
    ["근무지: 경기도 광주 오포읍", ["경기도"]],
    ["근무지: 경기도 광주시 초월읍", ["경기도"]],
    ["근무지: 서울특별시 강남구 (서울 본사)", ["서울특별시"]],
    ["근무지: 서울가나다병원 본원 (경기 고양시 일산동구)", ["경기"]],
    ["서울특별시 종로구 세종로 1", ["서울특별시"]],
    ["부산과학고 옆 부산 사무소", ["부산"]],
    ["근무지: 아래 참고", []],
  ])("'%s' → %j", (text, expected) => {
    expect(sidosWrittenIn(text)).toEqual(expected);
  });
});

describe("공고 판정 — 시·도가 여러 개 적힌 문장은 ①만 막고, 불일치는 가리지 않는다 (검토에서 찾음)", () => {
  const BUNDANG_HQ: CompanyFact = HQ; // 경기도 성남시 분당구
  const HAEUNDAE_HQ: CompanyFact = { ...HQ, value: "부산광역시 해운대구 ○○로 1" };

  it("'(서울 아님)'이 적힌 근무지와 제목 [서울]은 ② 불일치다", async () => {
    const title = "[서울] 영업 담당 채용";
    const place = "근무지: 부산 해운대구 (서울 아님)";
    const ask = fakeAsk([
      { source: "posting", where: "제목", text: title, sido: "서울", sigungu: "", vague: "" },
      { source: "posting", where: "근무지", text: place, sido: "부산", sigungu: "해운대구", vague: "" },
    ]);

    const { verdict } = await judgePosting(
      { posting: [title, place].join("\n"), condition: "location", asOf: AS_OF },
      { ask },
    );

    expect(verdict.code).toBe("CONFLICT");
  });

  it("통근 설명에 제목의 시·도가 적혀 있으면 불일치로 확정하지 못하고 ④다 (한계: 놓치는 ②)", async () => {
    // 코드는 '서울 강남역에서 20분'(통근 설명)과 '서울 강남구 또는 부산 해운대구'(후보)의 서울을 가르지 못한다.
    // 11-21 통화: 후보를 다 읽었는지 불확실하면 ②를 내지 않고 ④로 둔다.
    const title = "[서울 강남구] 품질관리 채용";
    const place = "근무지: 경기 성남시 분당구 (서울 강남역에서 20분)";
    const ask = fakeAsk([
      { source: "posting", where: "제목", text: title, sido: "서울", sigungu: "강남구", vague: "" },
      { source: "posting", where: "근무지", text: place, sido: "경기", sigungu: "성남시 분당구", vague: "" },
    ]);

    const { verdict } = await judgePosting(
      { posting: [title, place].join("\n"), condition: "location", facts: [BUNDANG_HQ], asOf: AS_OF },
      { ask },
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toContain("불일치로 확정하지 않았습니다");
  });

  it("'서울과 부산 해운대구'를 AI가 부산 하나로 답해도 ①을 내지 않는다", async () => {
    const place = "근무지: 서울과 부산 해운대구";
    const ask = fakeAsk([
      { source: "posting", where: "근무지", text: place, sido: "부산", sigungu: "해운대구", vague: "" },
    ]);

    const { verdict } = await judgePosting(
      { posting: place, condition: "location", facts: [HAEUNDAE_HQ], asOf: AS_OF },
      { ask },
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toContain("시·도 이름이 여러 개 적혀 있습니다(서울, 부산)");
  });

  it("통근 설명에 다른 시·도가 적혀 있으면 공식 주소와 같아도 ①을 내지 않는다 (한계: ④가 된다)", async () => {
    const place = "근무지: 경기 성남시 분당구 (서울 강남역에서 20분)";
    const ask = fakeAsk([
      { source: "posting", where: "근무지", text: place, sido: "경기", sigungu: "성남시 분당구", vague: "" },
    ]);

    const { verdict } = await judgePosting(
      { posting: place, condition: "location", facts: [BUNDANG_HQ], asOf: AS_OF },
      { ask },
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.questions).toEqual(["근무지 문장에 적힌 경기, 서울 가운데 실제로 일하는 곳은 어디인가요?"]);
  });

  it("시·도가 하나만 적힌 문장은 그대로 ①이다", async () => {
    const place = "근무지: 경기 성남시 분당구 판교역로 1";
    const ask = fakeAsk([
      { source: "posting", where: "근무지", text: place, sido: "경기", sigungu: "성남시 분당구", vague: "" },
    ]);

    const { verdict } = await judgePosting(
      { posting: place, condition: "location", facts: [BUNDANG_HQ], asOf: AS_OF },
      { ask },
    );

    expect(verdict.code).toBe("CONFIRMED");
  });
});

describe("공고 판정 — '경기, 광주'와 한 곳만 답한 여러 곳 문장 (네 번째 검토에서 찾음)", () => {
  it("'경기, 광주 (경기: 성남시 분당구)'를 AI가 성남 하나로 답해도 ①을 내지 않는다", async () => {
    // 쉼표로 나눈 '경기, 광주'는 두 곳이다. 경기도 광주시를 줄여 쓴 것으로 합치지 않는다.
    const place = "근무지: 경기, 광주 (경기: 성남시 분당구)";
    const ask = fakeAsk([
      { source: "posting", where: "근무지", text: place, sido: "경기", sigungu: "성남시 분당구", vague: "" },
    ]);

    const { verdict } = await judgePosting(
      { posting: place, condition: "location", facts: [HQ], asOf: AS_OF },
      { ask },
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toContain("시·도 이름이 여러 개 적혀 있습니다(경기, 광주)");
  });

  it("여러 곳 문장을 AI가 한 곳으로만 답했고 그곳이 제목과 달라도, 제목의 지역이 그 문장에 적혀 있으면 ②가 아니라 ④다 (11-21 통화에서 정함)", async () => {
    // 제목 [부산], 근무지 '서울 강남구, 부산 해운대구'를 AI가 서울 강남구 하나로만 답한 경우.
    // 부산은 근무지 문장에도 적혀 있으므로 어긋나지 않는다. AI가 그 문장의 지역을 다 읽지 못한 것이다.
    // '부산 해운대구 (서울 아님)' + 제목 [서울]처럼 그 지역이 아니라고 적힌 경우는 그대로 ②다 (위의 테스트).
    const title = "[부산] 생산직 채용";
    const place = "근무지: 서울 강남구, 부산 해운대구";
    const ask = fakeAsk([
      { source: "posting", where: "제목", text: title, sido: "부산", sigungu: "", vague: "" },
      { source: "posting", where: "근무지", text: place, sido: "서울", sigungu: "강남구", vague: "" },
    ]);

    const { verdict } = await judgePosting(
      { posting: [title, place].join("\n"), condition: "location", asOf: AS_OF },
      { ask },
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toBe(
      "공고의 근무지 문장에 다른 문장의 지역(부산)도 함께 적혀 있습니다. AI가 그 문장의 지역을 모두 읽었는지 확인할 수 없어 불일치로 확정하지 않았습니다. 아래 문장을 직접 확인해 주세요.",
    );
    expect(verdict.evidence.map((item) => item.text)).toEqual([title, place]);
    expect(verdict.questions).toEqual(["공고에 여러 지역이 적혀 있는데, 제가 지원하는 자리의 실제 근무지는 어디인가요?"]);
  });
});

describe("공고 판정 — 보수", () => {
  // 지어낸 공고 글
  const PAY_POSTING = [
    "[판교] 회계 담당자 신입 채용",
    "급여: 월 2,250,000원",
    "근무시간: 주 40시간 (09:00~18:00)",
    "채용담당자 홍길동 (010-0000-0000)",
  ].join("\n");
  const pay = (where: string, text: string, unit: string, amount: number, weeklyHours = 0) => ({
    source: "posting",
    where,
    text,
    unit,
    amount,
    weeklyHours,
  });

  it("기준 공고의 연봉이 월급과 병기되어도 두 게시본에 적힌 연봉을 먼저 견준다", async () => {
    const original = "급여: 연봉 3,000만원 (월 250만원)";
    const other = "연봉 3,600만원";
    const candidates = [pay("급여", original, "연봉", 30_000_000), pay("급여", original, "월급", 2_500_000),
      { ...pay("급여", other, "연봉", 36_000_000), source: "comparison" }];
    for (const ask of [fakeAsk(candidates), fakeAsk([...candidates].reverse())]) {
      const { verdict } = await judgePosting({ posting: original, comparison: other, condition: "pay", asOf: AS_OF }, { ask });
      expect(verdict.code).toBe("CONFLICT");
      expect(verdict.reason).toContain("연봉 30,000,000원");
      expect(verdict.reason).toContain("연봉 36,000,000원");
    }
  });

  it.each([
    ["개발직 월 225만원", "경비직 근무시간: 주 40시간", "NOT_COMPARABLE"],
    ["개발직 월 225만원", "개발직 근무시간: 주 40시간", "CONFIRMED"],
    ["모집분야: 개발\n월 225만원", "모집분야: 경비\n근무시간: 주 40시간", "NOT_COMPARABLE"],
    ["[개발]\n월 225만원", "[개발]\n근무시간: 주 40시간", "CONFIRMED"],
    ["[개발]\n월 225만원", "공통 근무시간: 주 40시간", "CONFIRMED"],
  ])("두 게시본의 급여와 근무시간이 같은 직무에 적용되는지 본다: %s / %s", async (posting, comparison, code) => {
    const ask = fakeAsk([pay("급여", "월 225만원", "월급", 2_250_000),
      { ...pay("근무시간", "주 40시간", "", 0, 40), source: "comparison" }]);
    const { verdict } = await judgePosting({ posting, comparison, condition: "pay", asOf: AS_OF }, { ask });
    expect(verdict.code).toBe(code);
    if (code === "NOT_COMPARABLE") expect(verdict.evidence.some((e) => e.text === "주 40시간")).toBe(false);
  });

  it.each([
    ["급여: 월 250만원 (주 40시간)", "", "CONFIRMED"],
    ["급여: 월 250만원", "근무시간: 주 40시간", "CONFIRMED"],
    ["급여: 월 250만원", "", "NOT_COMPARABLE"],
  ])("모든 모집분야에 같은 급여가 반복되면 해당 분야 전체의 시간을 대조한다 (%s, %s)", async (salary, secondHours, code) => {
    const hours = "근무시간: 주 40시간";
    const combined = salary.includes("주 40시간");
    const posting = ["모집분야: 영업", salary, combined ? "" : hours, "모집분야: 개발", salary, secondHours].filter(Boolean).join("\n");
    const ask = fakeAsk([pay("급여", salary, "월급", 2_500_000, combined ? 40 : 0),
      ...(combined ? [] : [pay("근무시간", hours, "", 0, 40)])]);
    const { verdict } = await judgePosting({ posting, condition: "pay", asOf: AS_OF }, { ask });
    expect(verdict.code).toBe(code);
  });

  it.each(["계약직", "상근직", "무기계약직", "신입직", "경력직", "인턴직", "신입·경력직"])("고용형태·지원 자격 %s를 별도 직무로 보지 않고 한 자리의 시간을 쓴다", async (type) => {
    const salary = `급여: ${type} 월 250만원`;
    const hours = "근무시간: 주 40시간";
    const ask = fakeAsk([pay("급여", salary, "월급", 2_500_000), pay("근무시간", hours, "", 0, 40)]);
    const { verdict } = await judgePosting({ posting: salary + "\n" + hours, condition: "pay", asOf: AS_OF }, { ask });
    expect(verdict.code).toBe("CONFIRMED");
  });

  it.each([true, false])("같은 월급을 받는 두 직무의 시간이 다르면 순서와 무관하게 ③이다 (%s)", async (reverse) => {
    const rows = ["개발직 월 250만원 (주 40시간)", "경비직 월 250만원 (주 20시간)"];
    if (reverse) rows.reverse();
    const ask = fakeAsk(rows.map((row) => pay("급여", row, "월급", 2_500_000, row.includes("40시간") ? 40 : 20)));
    const { verdict } = await judgePosting({ posting: rows.join("\n"), condition: "pay", asOf: AS_OF }, { ask });
    expect(verdict.code).toBe("NOT_COMPARABLE");
    expect(verdict.reason).toContain("다르게 적혀");
  });

  it.each(["\n", "\r\n"])("두 줄에 걸친 급여와 시간의 원문 위치를 찾는다 (%j)", async (newline) => {
    const posting = ["급여: 월 250만원", "근무시간: 주 40시간"].join(newline);
    const ask = fakeAsk([pay("급여", posting, "월급", 2_500_000, 40)]);
    const { verdict } = await judgePosting({ posting, condition: "pay", asOf: AS_OF }, { ask });
    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.evidence.some((e) => e.text === posting)).toBe(true);
  });

  it("두 모집단위에 걸친 하나의 인용은 다른 직무의 시간으로 급여를 비교하지 않는다", async () => {
    const quote = "급여: 월 250만원\n모집분야: 경비\n근무시간: 주 40시간";
    const ask = fakeAsk([pay("급여", quote, "월급", 2_500_000, 40)]);
    const { verdict } = await judgePosting({ posting: "모집분야: 개발\n" + quote, condition: "pay", asOf: AS_OF }, { ask });
    expect(verdict.code).toBe("NOT_COMPARABLE");
  });

  it.each([true, false])("하나의 행에 두 직무가 있으면 인용이 특정한 직무만 연결한다 (%s)", async (named) => {
    const salaries = ["개발직 월 250만원", "경비직 월 250만원"];
    const hours = ["개발직 주 40시간", "경비직 주 40시간"];
    const posting = [...salaries, hours.join(", ")].join("\n");
    const ask = fakeAsk([...salaries.map((row) => pay("급여", row, "월급", 2_500_000)),
      ...(named ? hours : ["주 40시간"]).map((row) => pay("근무시간", row, "", 0, 40))]);
    const { verdict } = await judgePosting({ posting, condition: "pay", asOf: AS_OF }, { ask });
    expect(verdict.code).toBe(named ? "CONFIRMED" : "NOT_COMPARABLE");
  });

  it.each([true, false])("두 번째 게시본의 더 낮은 급여를 골라도 모든 직무의 시간을 확인한다 (%s)", async (both) => {
    const jobs = ["개발직", "경비직"];
    const base = jobs.map((job) => job + " 월 260~300만원");
    const second = jobs.map((job) => job + " 월 250~300만원");
    const hours = (both ? jobs : jobs.slice(0, 1)).map((job) => job + " 주 40시간");
    const comparison = [...second, ...hours].join("\n");
    const ask = fakeAsk([...base.map((line) => pay("급여", line, "월급", 2_600_000)),
      ...second.map((line) => ({ ...pay("급여", line, "월급", 2_500_000), source: "comparison" })),
      ...hours.map((line) => ({ ...pay("근무시간", line, "", 0, 40), source: "comparison" }))]);
    const { verdict } = await judgePosting({ posting: base.join("\n"), comparison, condition: "pay", asOf: AS_OF }, { ask });
    expect(verdict.code).toBe(both ? "CONFIRMED" : "NOT_COMPARABLE");
  });

  it.each([
    ["개발직:월 250만원", "경비직:주 40시간", "NOT_COMPARABLE"],
    ["개발직：월 250만원", "개발직：주 40시간", "CONFIRMED"],
    ["모집분야: 개발\n월 250만원", "[경비] 주 40시간", "NOT_COMPARABLE"],
    ["[개발]\n월 250만원", "[경비] 신입 1명\n주 40시간", "NOT_COMPARABLE"],
    ["[개발] 정규직\n월 250만원", "[경비] 신입 1명\n주 40시간", "NOT_COMPARABLE"],
    ["모집분야: 개발\n월 250만원", "[개발] 주 40시간", "CONFIRMED"],
    ["[경비]\n모집분야: 개발\n월 250만원", "[경비] 주 40시간", "NOT_COMPARABLE"],
  ])("콜론·대괄호·모집분야 원문 표제를 급여와 시간에 연결한다 (%s / %s)", async (salary, hours, code) => {
    const ask = fakeAsk([pay("급여", "월 250만원", "월급", 2_500_000), pay("근무시간", "주 40시간", "", 0, 40)]);
    const { verdict } = await judgePosting({ posting: salary + "\n" + hours, condition: "pay", asOf: AS_OF }, { ask });
    expect(verdict.code).toBe(code);
  });

  it.each([["영업", "NOT_COMPARABLE"], ["개발", "CONFLICT"]])("두 게시본의 급여 표에서 직무가 같을 때만 금액을 비교한다 (%s)", async (role, code) => {
    const posting = "모집분야 | 급여\n개발 | 월 250만원";
    const comparison = `모집분야 | 급여\n${role} | 월 300만원`;
    const ask = fakeAsk([pay("급여", "월 250만원", "월급", 2_500_000),
      { ...pay("급여", "월 300만원", "월급", 3_000_000), source: "comparison" }]);
    const { verdict } = await judgePosting({ posting, comparison, condition: "pay", asOf: AS_OF }, { ask });
    expect(verdict.code).toBe(code);
  });

  it("같은 줄에 두 직무가 있어도 경비직 시간을 개발직 급여에 쓰지 않는다", async () => {
    const posting = "개발직 월 225만원, 경비직 주 40시간";
    const ask = fakeAsk([pay("급여", posting, "월급", 2_250_000, 40)]);
    const { verdict } = await judgePosting({ posting, condition: "pay", asOf: AS_OF }, { ask });
    expect(verdict.code).toBe("NOT_COMPARABLE");
  });

  it("월급과 주 40시간이 있고 최저임금 이상이면 ① 확인이고 공고 문장·계산·고시가 근거에 실린다", async () => {
    const ask = fakeAsk([
      pay("급여", "급여: 월 2,250,000원", "월급", 2_250_000),
      pay("근무시간", "근무시간: 주 40시간 (09:00~18:00)", "", 0, 40),
    ]);

    const result = await judgePosting({ posting: PAY_POSTING, condition: "pay", asOf: AS_OF }, { ask });

    expect(sentRequest(ask).user).toContain("급여 문장과 주 근무시간 문장");
    expect(result.verdict.condition).toBe("pay");
    expect(result.verdict.code).toBe("CONFIRMED");
    // 2026년과 2027년 최저임금을 함께 견주므로 계산 줄과 고시가 해마다 하나씩 실린다.
    expect(result.verdict.evidence.map((item) => item.kind)).toEqual([
      "posting",
      "posting",
      "calc",
      "calc",
      "official",
      "official",
    ]);
    // 2027년 월 환산액(2,236,300원)보다도 많아 질문이 없다.
    expect(result.verdict.questions).toEqual([]);
  });

  it("월급이 최저임금 월 환산액보다 적으면 ② 불일치다", async () => {
    const posting = "급여: 월 2,000,000원\n근무시간: 주 40시간";
    const ask = fakeAsk([
      pay("급여", "급여: 월 2,000,000원", "월급", 2_000_000),
      pay("근무시간", "근무시간: 주 40시간", "", 0, 40),
    ]);

    const result = await judgePosting({ posting, condition: "pay", asOf: AS_OF }, { ask });

    expect(result.verdict.code).toBe("CONFLICT");
    expect(result.verdict.reason).toContain("2,156,880원보다 156,880원 적습니다");
  });

  it("월급은 있는데 주 근무시간을 코드가 읽지 못하면(AI가 40이라고 해도) ③ 비교 곤란이다", async () => {
    const posting = "급여: 월 2,250,000원\n근무시간: 09:00~18:00";
    const ask = fakeAsk([
      pay("급여", "급여: 월 2,250,000원", "월급", 2_250_000),
      pay("근무시간", "근무시간: 09:00~18:00", "", 0, 40),
    ]);

    const result = await judgePosting({ posting, condition: "pay", asOf: AS_OF }, { ask });

    expect(result.verdict.code).toBe("NOT_COMPARABLE");
    expect(result.verdict.questions).toEqual(["주 근무시간은 몇 시간인가요?"]);
  });

  it("금액 없이 회사 내규만 있고 회사 전체 평균 급여가 있으면 ③이다", async () => {
    const posting = "급여: 회사 내규에 따름";
    const avg: CompanyFact = { ...HQ, key: "avg_pay", value: "1인 평균 급여 6,200만원" };
    const ask = fakeAsk([pay("급여", "급여: 회사 내규에 따름", "", 0)]);

    const result = await judgePosting({ posting, condition: "pay", facts: [avg], asOf: AS_OF }, { ask });

    expect(result.verdict.code).toBe("NOT_COMPARABLE");
    expect(result.verdict.reason).toContain("회사 전체 평균이고 신입 초봉이 아닙니다");
  });

  it("금액 없이 회사 내규만 있고 공식 자료도 없으면 ④ 근거 부족이다", async () => {
    const posting = "급여: 회사 내규에 따름";
    const ask = fakeAsk([pay("급여", "급여: 회사 내규에 따름", "", 0)]);

    const result = await judgePosting({ posting, condition: "pay", asOf: AS_OF }, { ask });

    expect(result.verdict.code).toBe("NO_EVIDENCE");
    expect(result.verdict.reason).toContain("회사 내규에 따름");
  });

  it("AI가 답한 금액을 코드가 문장에서 확인하지 못하면, 금액이 없다고 하지 않고 ④로 두어 직접 확인하게 한다", async () => {
    const posting = "급여: 연봉 3,000만원\n근무시간: 주 40시간";
    const ask = fakeAsk([
      // 문장에는 3,000만원인데 AI가 3,500만원이라고 답한 경우
      pay("급여", "급여: 연봉 3,000만원", "연봉", 35_000_000),
      pay("근무시간", "근무시간: 주 40시간", "", 0, 40),
    ]);

    const result = await judgePosting({ posting, condition: "pay", asOf: AS_OF }, { ask });

    expect(result.verdict.code).toBe("NO_EVIDENCE");
    expect(result.verdict.reason).not.toContain("금액이 적혀 있지 않습니다");
    expect(result.verdict.reason).toContain("직접 확인");
    expect(result.verdict.evidence.map((item) => item.text)).toContain("급여: 연봉 3,000만원");
    expect(result.dropped).toContainEqual({ text: "급여: 연봉 3,000만원", reason: "value-not-in-text", field: "amount" });
  });

  it("금액은 문장에 있는데 단위 말이 없으면 ③이고, 어느 단위인지 묻는다", async () => {
    const posting = "급여: 3,000만원\n근무시간: 주 40시간";
    const ask = fakeAsk([
      pay("급여", "급여: 3,000만원", "연봉", 30_000_000),
      pay("근무시간", "근무시간: 주 40시간", "", 0, 40),
    ]);

    const result = await judgePosting({ posting, condition: "pay", asOf: AS_OF }, { ask });

    expect(result.verdict.code).toBe("NOT_COMPARABLE");
    expect(result.verdict.questions).toEqual(["공고에 적힌 30,000,000원은 시급·월급·연봉 가운데 어느 것인가요?"]);
    expect(result.dropped).toContainEqual({ text: "급여: 3,000만원", reason: "value-not-in-text", field: "unit" });
  });

  it("한 문장에 수습 금액과 그 뒤 금액이 있으면 코드가 수습 금액을 가려 그 뒤 금액으로 견주고, 어느 금액인지 묻지 않는다", async () => {
    const posting = "급여: 수습 3개월간 월 230만원, 이후 월 250만원\n근무시간: 주 40시간";
    const text = "급여: 수습 3개월간 월 230만원, 이후 월 250만원";
    const ask = fakeAsk([
      pay("급여", text, "월급", 2_300_000),
      pay("급여", text, "월급", 2_500_000),
      pay("근무시간", "근무시간: 주 40시간", "", 0, 40),
    ]);

    const result = await judgePosting({ posting, condition: "pay", asOf: AS_OF }, { ask });

    expect(result.verdict.code).toBe("CONFIRMED");
    expect(result.verdict.reason).toContain("공고의 급여는 월 2,500,000원(주 40시간)입니다.");
    expect(result.verdict.reason).toContain("수습 기간의 급여는 월 2,300,000원으로 따로 적혀 있습니다.");
    expect(result.verdict.questions).toEqual([]);
  });

  it("AI가 범위의 높은 금액을 답해도 범위를 그대로 적고 가장 낮은 금액으로 견준다", async () => {
    const posting = "급여: 월 200~300만원\n근무시간: 주 40시간";
    const ask = fakeAsk([
      pay("급여", "급여: 월 200~300만원", "월급", 3_000_000),
      pay("근무시간", "근무시간: 주 40시간", "", 0, 40),
    ]);

    const result = await judgePosting({ posting, condition: "pay", asOf: AS_OF }, { ask });

    expect(result.verdict.code).toBe("CONFLICT");
    expect(result.verdict.reason).toContain("공고의 급여는 월 2,000,000~3,000,000원(주 40시간)입니다.");
    expect(result.verdict.reason).toContain("범위의 가장 낮은 금액으로 견주었습니다.");
  });

  it("고정 연장수당이 들어 있다고 적힌 급여는 ③이고 기본급을 묻는다", async () => {
    const posting = "급여: 월 250만원 (고정 연장수당 포함)\n근무시간: 주 40시간";
    const ask = fakeAsk([
      pay("급여", "급여: 월 250만원 (고정 연장수당 포함)", "월급", 2_500_000),
      pay("근무시간", "근무시간: 주 40시간", "", 0, 40),
    ]);

    const result = await judgePosting({ posting, condition: "pay", asOf: AS_OF }, { ask });

    expect(result.verdict.code).toBe("NOT_COMPARABLE");
    expect(result.verdict.questions).toEqual(["기본급과 고정 연장수당은 각각 얼마인가요?"]);
  });

  it("시급과 그 월 금액을 함께 적은 급여를 AI가 금액마다 답해도 여러 가지로 보지 않고 시급으로 견준다", async () => {
    const text = "급여: 시급 10,320원 (월 2,156,880원)";
    const ask = fakeAsk([pay("급여", text, "시급", 10_320), pay("급여", text, "월급", 2_156_880)]);

    const result = await judgePosting({ posting: text, condition: "pay", asOf: AS_OF }, { ask });

    expect(result.verdict.code).toBe("NOT_COMPARABLE");
    expect(result.verdict.reason).toContain("공고의 급여는 시급 10,320원입니다.");
    expect(result.verdict.reason).not.toContain("여러 가지");
  });

  it("연봉 금액을 AI가 월급이라고 답하면(연봉 2,400만원 (월 200만원)의 2,400만원) 월 2,400만원으로 견주지 않는다", async () => {
    const text = "급여: 연봉 2,400만원 (월 200만원)";
    const posting = `${text}\n근무시간: 주 40시간`;
    const ask = fakeAsk([pay("급여", text, "월급", 24_000_000), pay("근무시간", "근무시간: 주 40시간", "", 0, 40)]);

    const result = await judgePosting({ posting, condition: "pay", asOf: AS_OF }, { ask });

    expect(result.verdict.code).not.toBe("CONFIRMED");
    expect(result.verdict.reason).not.toContain("월 24,000,000원");
    expect(result.dropped).toContainEqual({ text, reason: "value-not-in-text", field: "unit" });
  });

  it("AI에 보내는 보수 요청에도 연락처가 가려져 있다", async () => {
    const ask = fakeAsk([]);

    await judgePosting({ posting: PAY_POSTING, condition: "pay", asOf: AS_OF }, { ask });

    expect(sentRequest(ask).user).not.toContain("010-0000-0000");
    expect(sentRequest(ask).user).not.toContain("홍길동");
  });
});

describe("공고 판정 — 근무지 칸에 여러 줄로 적힌 목록 (실제 AI 호출에서 찾음)", () => {
  // 실제 호출에서 '근무지' 아래에 줄마다 다른 지역을 적은 공고가 ② 불일치로 나왔다.
  // 줄바꿈 하나로 '한 문장에 여러 곳(④)'이 '문장끼리 다름(②)'으로 바뀌면 안 된다.
  const place = (source: string, where: string, text: string, sido: string, sigungu: string) => ({
    source,
    where,
    text,
    sido,
    sigungu,
    vague: "",
  });
  const BULLETS = ["- 부산 남구 (본사)", "- 경남 하동군", "- 인천 서구"];
  const bulletAnswers = [
    place("posting", "근무지", BULLETS[0], "부산", "남구"),
    place("posting", "근무지", BULLETS[1], "경남", "하동군"),
    place("posting", "근무지", BULLETS[2], "인천", "서구"),
  ];

  it.each([
    ["[영업] 근무지: 서울 강남구\n[개발] 근무지: 부산 해운대구", "근무지: 서울 강남구", "근무지: 부산 해운대구"],
    ["[양산기술]\n근무지: 서울 강남구\n[공정검증]\n근무지: 부산 해운대구", "서울 강남구", "부산 해운대구"],
    ["모집분야: 공채\n[양산기술]\n서울 강남구에서 근무합니다.\n[공정검증]\n부산 해운대구에서 근무합니다.", "서울 강남구에서 근무합니다.", "부산 해운대구에서 근무합니다."],
    ["모집분야: 공채\n[양산기술]\n서울 강남구에서 근무합니다.\n[공정검증]\n부산 해운대구에서 근무합니다.", "서울 강남구", "부산 해운대구"],
    ["모집분야: 공채\n[양산기술]\n배치 장소: 서울 강남구 본사\n[공정검증]\n배치 장소: 부산 해운대구 본사", "서울 강남구", "부산 해운대구"],
    ["| 근무지 | 모집분야 |\n| --- | --- |\n| 서울 강남구 | 양산기술 |\n| 부산 해운대구 | 공정검증 |", "서울 강남구", "부산 해운대구"],
    ["모집분야\t근무지\n양산기술\t서울 강남구\n공정검증\t부산 해운대구", "서울 강남구", "부산 해운대구"],
  ])("서로 다른 모집단위면 후보가 지역만 인용하거나 칸을 다르게 분류해도 ④다: %s", async (posting, first, second) => {
    const { verdict } = await judgePosting(
      { posting, condition: "location", asOf: AS_OF, facts: [HQ] },
      { ask: fakeAsk([place("posting", "근무지", first, "서울", "강남구"), place("posting", "본문", second, "부산", "해운대구")]) },
    );
    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.evidence.map((item) => item.text)).toEqual([first, second]);
    expect(verdict.questions[0]).toContain("모집단위");
  });

  it.each([
    ["[서울 강남구] 개발자 채용", "서울", "강남구", "CONFLICT"],
    ["[경기] 개발자 채용", "경기", "", "CONFIRMED"],
  ])("직무가 하나이면 상세 근무지를 제목과 대조한다 (제목 %s)", async (title, sido, sigungu, code) => {
    const detail = "근무지: 경기 성남시 분당구";
    const { verdict } = await judgePosting(
      { posting: [title, "모집분야: 개발", detail].join("\n"), condition: "location", asOf: AS_OF, facts: [HQ] },
      { ask: fakeAsk([place("posting", "제목", title, sido, sigungu), place("posting", "근무지", detail, "경기", "성남시 분당구")]) },
    );
    expect(verdict.code).toBe(code);
  });

  it("한쪽 게시본에만 직무가 적혀 있어도 두 게시본의 근무지를 대조한다", async () => {
    const first = "근무지: 서울 강남구";
    const second = "근무지: 부산 해운대구";
    const { verdict } = await judgePosting(
      { posting: first, comparison: `모집분야: 개발\n${second}`, condition: "location", asOf: AS_OF },
      { ask: fakeAsk([place("posting", "근무지", first, "서울", "강남구"), place("comparison", "근무지", second, "부산", "해운대구")]) },
    );
    expect(verdict.code).toBe("CONFLICT");
  });

  it.each([
    ["경기", "근무지: 경기 성남시 분당구", "근무지: 경기 성남시 분당구", "CONFIRMED"],
    ["부산", "근무지: 경기 성남시 분당구", "근무지: 경기 성남시 분당구", "CONFLICT"],
    ["부산", "회사 주소: 경기 성남시 분당구 정자동", "경기 성남시 분당구", "CONFLICT"],
  ])("한 자리의 요약·상세에 같은 근무지가 반복돼도 제목 지역 %s와 대조한다", async (sido, summary, quote, code) => {
    const title = `[${sido}] 개발자 채용`;
    const posting = [title, summary, "모집분야: 개발", "근무지: 경기 성남시 분당구"].join("\n");
    const { verdict } = await judgePosting(
      { posting, condition: "location", asOf: AS_OF, facts: [HQ] },
      { ask: fakeAsk([place("posting", "제목", title, sido, ""), place("posting", "근무지", quote, "경기", "성남시 분당구")]) },
    );
    expect(verdict.code).toBe(code);
  });

  it.each([
    ["모집분야: 개발\n[근무조건]", "[서울] 개발자 채용", "서울", "CONFLICT"],
    ["모집분야: 개발\n[모집요강]", "[경기] 개발자 채용", "경기", "CONFIRMED"],
    ["직무: 백엔드 개발\n모집분야: 신입 공채", "[서울] 개발자 채용", "서울", "CONFLICT"],
    ["모집분야: 신입 공채\n고용형태: 정규직\n직무: 백엔드 개발", "[서울] 개발자 채용", "서울", "CONFLICT"],
    ["모집분야: 신입 공채\n[담당업무]\n모집인원: 1명\n직무: 백엔드 개발", "[경기] 개발자 채용", "경기", "CONFIRMED"],
    ["모집분야: 개발\n[채용 개요]", "[서울] 개발자 채용", "서울", "CONFLICT"],
    ["모집분야: 개발\n[근무 안내]", "[경기] 개발자 채용", "경기", "CONFIRMED"],
    ["모집분야: 개발\n[주요업무]\n- 웹 서비스 개발\n[자격요건]\n- 경력 무관\n[근무조건]", "[경기] 개발자 채용", "경기", "CONFIRMED"],
    ["모집분야: 개발\n[주요업무]\n- 웹 서비스 개발\n[자격요건]\n- 경력 무관\n[근무조건]", "[서울] 개발자 채용", "서울", "CONFLICT"],
    ["모집분야: 개발\n[주요업무]\n- 고객사 상주 근무하며 시스템 운영\n[자격요건]\n- 경력 무관\n[근무조건]", "[서울] 개발자 채용", "서울", "CONFLICT"],
    ["모집분야: 개발\n[근무시간]\n주 5일 근무합니다.\n[자격요건]\n- 경력 무관\n[근무조건]", "[경기] 개발자 채용", "경기", "CONFIRMED"],
    ["모집분야: 신입 공채\n직무: 백엔드 개발", "[서울] 개발자 채용", "서울", "CONFLICT"],
  ])("직무와 함께 적힌 표제나 속성은 별도 자리가 아니다 (%s)", async (fields, title, sido, code) => {
    const detail = "근무지: 경기 성남시 분당구";
    const { verdict } = await judgePosting(
      { posting: [title, fields, detail].join("\n"), condition: "location", asOf: AS_OF, facts: [HQ] },
      { ask: fakeAsk([place("posting", "제목", title, sido, ""), place("posting", "근무지", detail, "경기", "성남시 분당구")]) },
    );
    expect(verdict.code).toBe(code);
  });

  it.each([
    ["모집분야: 개발\n", "", "CONFLICT"],
    ["", "모집분야: 개발", "NO_EVIDENCE"],
  ])("상세 두 줄은 같은 게시본에 적힌 직무에만 귀속한다 (%s, %s)", async (heading, comparison, code) => {
    const first = "근무지: 서울 강남구";
    const second = "부산 해운대구 공장에서 근무합니다.";
    const { verdict } = await judgePosting(
      { posting: `${heading}${first}\n담당업무: 장비 점검\n${second}`, comparison, condition: "location", asOf: AS_OF },
      { ask: fakeAsk([place("posting", "근무지", first, "서울", "강남구"), place("posting", "본문", second, "부산", "해운대구")]) },
    );
    expect(verdict.code).toBe(code);
  });

  it("근무조건 표제가 하나이면 일반 본문과 상세 근무지를 공식 본사와 함께 대조한다", async () => {
    const detail = "근무지: 경기 성남시 분당구";
    const sentence = "경기 본사에서 근무합니다.";
    const { verdict } = await judgePosting(
      { posting: [sentence, "[근무조건]", detail].join("\n"), condition: "location", asOf: AS_OF, facts: [HQ] },
      { ask: fakeAsk([place("posting", "본문", sentence, "경기", ""), place("posting", "근무지", detail, "경기", "성남시 분당구")]) },
    );
    expect(verdict.code).toBe("CONFIRMED");
  });

  it("공공기관 양식에서 값 한 줄과 상세 주소에 같은 시·도가 나오면 공식 주소와 대조한다", async () => {
    const detail = "ㆍ근 무 처: 가나다의학원(경기도 성남시 분당구)";
    const posting = ["[직원채용] 정규직 의사직 상시 모집", "근무지", "경기", "[직무내용]", "ㆍ병리과 업무",
      "[우대사항]", "ㆍ분자 병리 경력자", "[근무조건]", detail, "[절차]", "1. 서류심사"].join("\n");
    const { verdict } = await judgePosting(
      { posting, condition: "location", asOf: AS_OF, facts: [HQ] },
      { ask: fakeAsk([place("posting", "근무지", "경기", "경기", ""), place("posting", "본문", detail, "경기도", "성남시 분당구")]) },
    );
    expect(verdict.code).toBe("CONFIRMED");
  });

  it("빈 줄과 공백만 있는 줄이 끼어도 같은 모집분야의 근무지 두 줄을 비교한다", async () => {
    const first = "근무지: 서울 강남구";
    const second = "근무지: 부산 해운대구";
    const { verdict } = await judgePosting(
      { posting: ["모집분야: 개발", "", first, "  ", second].join("\r\n"), condition: "location", asOf: AS_OF },
      { ask: fakeAsk([place("posting", "근무지", first, "서울", "강남구"), place("posting", "근무지", second, "부산", "해운대구")]) },
    );
    expect(verdict.code).toBe("CONFLICT");
  });

  it("다른 모집분야의 근무지가 추출되지 않아도 제목을 한 직무의 근거로 단정하지 않는다", async () => {
    const title = "[서울 강남구] 정기 채용";
    const detail = "근무지: 부산 해운대구";
    const { verdict } = await judgePosting(
      { posting: [title, "모집분야: 개발", detail, "모집분야: 영업", "추후 안내"].join("\n"), condition: "location", asOf: AS_OF },
      { ask: fakeAsk([place("posting", "제목", title, "서울", "강남구"), place("posting", "근무지", detail, "부산", "해운대구")]) },
    );
    expect(verdict.code).toBe("NO_EVIDENCE");
  });

  it("서로 다른 모집단위를 두 게시본에 하나씩 적어도 ④다", async () => {
    const first = "근무지: 서울 강남구";
    const second = "근무지: 부산 해운대구";
    const { verdict } = await judgePosting(
      { posting: `모집분야: 영업\n${first}`, comparison: `모집분야: 개발\n${second}`, condition: "location", asOf: AS_OF },
      { ask: fakeAsk([place("posting", "근무지", first, "서울", "강남구"), place("comparison", "근무지", second, "부산", "해운대구")]) },
    );
    expect(verdict.code).toBe("NO_EVIDENCE");
  });

  it.each([
    ["[근무조건]", "영업", "NO_EVIDENCE"],
    ["", "영업", "NO_EVIDENCE"],
    ["[근무조건]", "개발", "CONFLICT"],
  ])("직무별 근무지를 아래에 모아 적으면 각 줄에 명시된 모집분야를 따른다 (%s, %s)", async (heading, secondRole, code) => {
    const posting = ["모집분야: 개발", "담당업무: 웹 개발", "모집분야: 영업", "담당업무: 매장 판매",
      heading, "개발 근무지: 서울 강남구", `${secondRole} 근무지: 부산 해운대구`].join("\n");
    const { verdict } = await judgePosting(
      { posting, condition: "location", asOf: AS_OF },
      { ask: fakeAsk([place("posting", "근무지", "서울 강남구", "서울", "강남구"), place("posting", "근무지", "부산 해운대구", "부산", "해운대구")]) },
    );
    expect(verdict.code).toBe(code);
  });

  it("직무명이 같아도 한 게시본에서만 본사 모집단위를 지정하면 같은 자리인지 묻는다", async () => {
    const first = "근무지: 서울 강남구";
    const second = "근무지: 부산 해운대구";
    const { verdict } = await judgePosting(
      { posting: `직무: 영업\n${first}`, comparison: `모집단위: 본사\n직무: 영업\n${second}`, condition: "location", asOf: AS_OF },
      { ask: fakeAsk([place("posting", "근무지", first, "서울", "강남구"), place("comparison", "근무지", second, "부산", "해운대구")]) },
    );
    expect(verdict.code).toBe("NO_EVIDENCE");
  });

  it("공통 칸의 직무 이름이 두 모집단위에 겹치면 마지막 단위에 배정하지 않는다", async () => {
    const posting = ["모집단위: 본사", "직무: 영업", "모집단위: 지사", "직무: 영업",
      "[근무조건]", "영업 근무지: 서울 강남구", "영업 근무지: 부산 해운대구"].join("\n");
    const { verdict } = await judgePosting(
      { posting, condition: "location", asOf: AS_OF },
      { ask: fakeAsk([place("posting", "근무지", "서울 강남구", "서울", "강남구"), place("posting", "근무지", "부산 해운대구", "부산", "해운대구")]) },
    );
    expect(verdict.code).toBe("NO_EVIDENCE");
  });

  it.each([
    ["- 개발", "• 영업", "NO_EVIDENCE"],
    ["개발직", "영업직", "NO_EVIDENCE"],
    ["- 개발", "ㆍ개발", "CONFLICT"],
  ])("공통 칸의 목록 기호와 정확히 대응하지 않는 직무명을 처리한다 (%s, %s)", async (one, two, code) => {
    const posting = ["모집분야: 개발", "모집분야: 영업", "[근무조건]", `${one} 근무지: 서울 강남구`, `${two} 근무지: 부산 해운대구`].join("\n");
    const { verdict } = await judgePosting(
      { posting, condition: "location", asOf: AS_OF },
      { ask: fakeAsk([place("posting", "근무지", "서울 강남구", "서울", "강남구"), place("posting", "근무지", "부산 해운대구", "부산", "해운대구")]) },
    );
    expect(verdict.code).toBe(code);
  });

  it.each([
    ["모집단위: 본사\n직무: 영업\n근무지: 서울 강남구\n모집단위: 부산지사\n직무: 영업\n근무지: 부산 해운대구", "NO_EVIDENCE"],
    ["모집분야: 신입\n직무: 영업\n근무지: 서울 강남구\n직무: 영업\n모집분야: 경력\n근무지: 부산 해운대구", "NO_EVIDENCE"],
    ["직무 | 모집단위 | 근무지\n영업 | 본사 | 서울 강남구\n영업 | 부산지사 | 부산 해운대구", "NO_EVIDENCE"],
    ["모집단위: 본사\n직무: 영업\n근무지: 서울 강남구\n직무: 영업\n모집단위: 본사\n근무지: 부산 해운대구", "CONFLICT"],
  ])("같은 직무의 모집단위·분야까지 대조한다 (%s)", async (posting, code) => {
    const { verdict } = await judgePosting(
      { posting, condition: "location", asOf: AS_OF },
      { ask: fakeAsk([place("posting", "근무지", "서울 강남구", "서울", "강남구"), place("posting", "근무지", "부산 해운대구", "부산", "해운대구")]) },
    );
    expect(verdict.code).toBe(code);
  });

  it("모집단위가 달라도 두 곳 모두 같은 근무지를 명시하면 공식 주소와 대조한다", async () => {
    const first = "[물류] 근무지: 경기 성남시 분당구";
    const second = "[설계] 근무지: 경기 성남시 분당구";
    const { verdict } = await judgePosting(
      { posting: [first, second].join("\n"), condition: "location", asOf: AS_OF, facts: [HQ] },
      { ask: fakeAsk([first, second].map((text) => place("posting", "근무지", text, "경기", "성남시 분당구"))) },
    );
    expect(verdict.code).toBe("CONFIRMED");
  });

  it.each([1, 2])("같은 주소를 적은 직무가 %i개라도 주소가 빠진 직무가 있으면 ④다", async (count) => {
    const text = "근무지: 경기 성남시 분당구";
    const rows = ["개발", "설계"].slice(0, count).flatMap((role) => [`모집분야: ${role}`, text]);
    const { verdict } = await judgePosting(
      { posting: [...rows, "모집분야: 영업", "추후 안내"].join("\n"), condition: "location", asOf: AS_OF, facts: [HQ] },
      { ask: fakeAsk([place("posting", "근무지", text, "경기", "성남시 분당구")]) },
    );
    expect(verdict.code).toBe("NO_EVIDENCE");
  });

  it("여러 직무에 반복된 인용문을 첫 직무에 임의 배정하지 않는다", async () => {
    const first = "근무지: 서울 강남구";
    const second = "근무지: 부산 해운대구";
    const posting = ["직무: 물류", first, "직무: 설계", first, second].join("\n");
    const { verdict } = await judgePosting(
      { posting, condition: "location", asOf: AS_OF },
      { ask: fakeAsk([place("posting", "근무지", first, "서울", "강남구"), place("posting", "근무지", second, "부산", "해운대구")]) },
    );
    expect(verdict.code).toBe("NO_EVIDENCE");
  });

  it("근무지 줄을 AI가 제목으로 분류해도 같은 자리의 근거로 쓰지 않는다", async () => {
    const first = "근무지: 서울 강남구";
    const second = "근무지: 부산 해운대구";
    const { verdict } = await judgePosting(
      { posting: [first, second].join("\n"), condition: "location", asOf: AS_OF },
      { ask: fakeAsk([place("posting", "제목", first, "서울", "강남구"), place("posting", "근무지", second, "부산", "해운대구")]) },
    );
    expect(verdict.code).toBe("NO_EVIDENCE");
  });

  it("다른 모집단위가 있어도 한 모집단위 안의 명백한 불일치는 그 근거만으로 ②다", async () => {
    const first = "근무지: 서울 강남구";
    const second = "근무지: 부산 해운대구";
    const third = "근무지: 경기 화성시";
    const { verdict } = await judgePosting(
      { posting: ["모집분야: 개발", first, "담당업무: 장비 점검", second, "모집분야: 물류", third].join("\n"), condition: "location", asOf: AS_OF },
      { ask: fakeAsk([place("posting", "근무지", third, "경기", "화성시"), place("posting", "근무지", first, "서울", "강남구"), place("posting", "근무지", second, "부산", "해운대구")]) },
    );
    expect(verdict.code).toBe("CONFLICT");
    expect(verdict.evidence.map((item) => item.text)).toEqual([first, second]);
  });

  it("근무지 칸 아래 줄마다 다른 지역이 적혀 있으면 ②가 아니라 ④이고, 어디에서 일하는지 묻는다", async () => {
    const posting = ["가나다발전(주) 체험형인턴 채용공고", "근무지", ...BULLETS].join("\n");

    const { verdict } = await judgePosting(
      { posting, condition: "location", asOf: AS_OF },
      { ask: fakeAsk(bulletAnswers) },
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toBe(
      "공고의 근무지에 지역이 여러 곳 적혀 있습니다(부산 남구, 경남 하동군, 인천 서구). 이 가운데 어디에서 일하게 되는지는 공고만으로 알 수 없습니다.",
    );
    expect(verdict.questions).toEqual([
      "근무지가 부산 남구, 경남 하동군, 인천 서구로 적혀 있는데, 제가 지원하는 자리는 어디에서 일하게 되나요?",
      "제가 지원하는 직무는 근무지를 선택할 수 있나요, 아니면 합격 후 배정되나요?",
    ]);
    expect(verdict.evidence.map((item) => item.text)).toEqual(BULLETS);
  });

  it("제목의 지역이 그 목록 안에 있어도 ④다", async () => {
    const title = "[부산] 가나다발전 체험형 인턴 모집";
    const posting = [title, "근무지", BULLETS[0], BULLETS[1]].join("\n");

    const { verdict } = await judgePosting(
      { posting, condition: "location", asOf: AS_OF },
      { ask: fakeAsk([place("posting", "제목", title, "부산", ""), bulletAnswers[0], bulletAnswers[1]]) },
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toContain("공고의 근무지에 지역이 여러 곳 적혀 있습니다(부산 남구, 경남 하동군)");
  });

  it("제목의 지역이 그 목록 밖에 있으면 ②다 (11-21 통화에서 정함. 한 문장에 적은 목록과 같은 판정)", async () => {
    const title = "[대구] 가나다발전 체험형 인턴 모집";
    const posting = [title, "근무지", BULLETS[0], BULLETS[1]].join("\n");

    const { verdict } = await judgePosting(
      { posting, condition: "location", asOf: AS_OF },
      { ask: fakeAsk([place("posting", "제목", title, "대구", ""), bulletAnswers[0], bulletAnswers[1]]) },
    );

    expect(verdict.code).toBe("CONFLICT");
  });

  it("회사 사실이 있어도, 목록만으로는 어느 곳인지 알 수 없어 ④다", async () => {
    const posting = ["가나다전자 채용", "근무지", "- 경기 성남시 분당구", "- 부산 해운대구"].join("\n");

    const { verdict } = await judgePosting(
      { posting, condition: "location", facts: [HQ], asOf: AS_OF },
      {
        ask: fakeAsk([
          place("posting", "근무지", "- 경기 성남시 분당구", "경기", "성남시 분당구"),
          place("posting", "근무지", "- 부산 해운대구", "부산", "해운대구"),
        ]),
      },
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toContain("지역이 여러 곳 적혀 있습니다(경기 성남시 분당구, 부산 해운대구)");
  });

  it("목록인 칸을 빼고도 다른 칸끼리 어긋나면 ②는 그대로 알린다", async () => {
    const title = "[경기 화성시] 품질관리 담당";
    const workplace = "근무지: 경기 성남시 분당구";
    const posting = [title, workplace, "지사 안내", "- 서울 강남구", "- 부산 해운대구"].join("\n");

    const { verdict } = await judgePosting(
      { posting, condition: "location", asOf: AS_OF },
      {
        ask: fakeAsk([
          place("posting", "제목", title, "경기", "화성시"),
          place("posting", "근무지", workplace, "경기", "성남시 분당구"),
          place("posting", "본문", "- 서울 강남구", "서울", "강남구"),
          place("posting", "본문", "- 부산 해운대구", "부산", "해운대구"),
        ]),
      },
    );

    expect(verdict.code).toBe("CONFLICT");
    expect(verdict.evidence.map((item) => item.text)).toEqual([title, workplace]);
  });

  it("기준 공고와 두 번째 게시본의 근무지가 한 곳씩 다르면 ②다 (서로 다른 칸이다)", async () => {
    const first = "근무지: 서울 강남구";
    const second = "근무지: 부산 해운대구";

    const { verdict } = await judgePosting(
      { posting: first, comparison: second, condition: "location", asOf: AS_OF },
      {
        ask: fakeAsk([
          place("posting", "근무지", first, "서울", "강남구"),
          place("comparison", "근무지", second, "부산", "해운대구"),
        ]),
      },
    );

    expect(verdict.code).toBe("CONFLICT");
  });

  it("같은 칸의 두 줄이 같은 곳을 가리키면 목록으로 보지 않고 공식 주소와 대조한다", async () => {
    const posting = ["근무지: 경기 성남시", "상세 주소: 성남시 분당구 ○○로 1"].join("\n");

    const { verdict } = await judgePosting(
      { posting, condition: "location", facts: [HQ], asOf: AS_OF },
      {
        ask: fakeAsk([
          place("posting", "근무지", "근무지: 경기 성남시", "경기", "성남시"),
          place("posting", "근무지", "상세 주소: 성남시 분당구 ○○로 1", "", "성남시 분당구"),
        ]),
      },
    );

    expect(verdict.code).toBe("CONFIRMED");
  });

  it("같은 모집단위의 본문 두 문장이 서로 다른 근무지를 지정하면 ②다", async () => {
    const first = "입사 후 경기 화성시 공장에서 근무합니다.";
    const second = "근무 장소는 충북 청주시 사업장입니다.";

    const { verdict } = await judgePosting(
      { posting: ["모집단위: 물류", first, "복리후생: 4대 보험", "모집단위: 물류", second].join("\n"), condition: "location", asOf: AS_OF },
      {
        ask: fakeAsk([
          place("posting", "본문", first, "경기", "화성시"),
          place("posting", "본문", second, "충북", "청주시"),
        ]),
      },
    );

    expect(verdict.code).toBe("CONFLICT");
    expect(verdict.evidence.map((item) => item.text)).toEqual([first, second]);
  });

  it("직무 근거 없이 '근무지: …'가 두 번 적혀 있고 서로 다른 곳이면 ④다", async () => {
    const first = "근무지: 서울 강남구";
    const second = "근무지: 부산 해운대구";

    const { verdict } = await judgePosting(
      { posting: [first, "급여: 회사 내규", second].join("\n"), condition: "location", asOf: AS_OF },
      {
        ask: fakeAsk([
          place("posting", "근무지", first, "서울", "강남구"),
          place("posting", "근무지", second, "부산", "해운대구"),
        ]),
      },
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.evidence.map((item) => item.text)).toEqual([first, second]);
  });

  it("'상시 근무지는 …입니다'만으로 같은 자리를 단정하지 않고 ④로 두 문장을 보여 준다", async () => {
    const first = "상시 근무지는 경기 화성시 공장입니다.";
    const second = "상시 근무지는 충북 청주시 사업장입니다.";

    const { verdict } = await judgePosting(
      { posting: [first, second].join("\n"), condition: "location", asOf: AS_OF },
      {
        ask: fakeAsk([
          place("posting", "본문", first, "경기", "화성시"),
          place("posting", "본문", second, "충북", "청주시"),
        ]),
      },
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.evidence.map((item) => item.text)).toEqual([first, second]);
  });

  it("직무가 없는 근무지 두 줄에 상세 주소가 더 있어도 같은 자리의 불일치로 보지 않는다", async () => {
    const first = "근무지: 서울 강남구";
    const second = "근무지: 부산 해운대구";
    const detail = "상세 주소: 서울 강남구 테헤란로 1";

    const { verdict } = await judgePosting(
      { posting: [first, detail, "급여: 회사 내규", second].join("\n"), condition: "location", asOf: AS_OF },
      {
        ask: fakeAsk([
          place("posting", "근무지", first, "서울", "강남구"),
          place("posting", "근무지", detail, "", "강남구"),
          place("posting", "근무지", second, "부산", "해운대구"),
        ]),
      },
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
  });

  it("직무가 없는 본문의 두 근무지와 상세 주소를 함께 보여 주고 ④로 묻는다", async () => {
    const first = "입사 후 경기 화성시 공장에서 근무합니다.";
    const second = "근무 장소는 충북 청주시 사업장입니다.";
    const address = "사업장 주소: 충북 청주시 흥덕구 오송읍";

    const { verdict } = await judgePosting(
      { posting: [first, second, address].join("\n"), condition: "location", asOf: AS_OF },
      {
        ask: fakeAsk([
          place("posting", "본문", first, "경기", "화성시"),
          place("posting", "본문", second, "충북", "청주시"),
          place("posting", "본문", address, "충북", "청주시 흥덕구"),
        ]),
      },
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.evidence.map((item) => item.text)).toEqual([first, second, address]);
  });

  it("칸 이름과 첫 지역을 한 줄에 적고 아랫줄에 다른 지역을 이어 적은 목록도 ②가 아니라 ④다 (검토에서 찾음)", async () => {
    // '근무지: 부산 남구 (본사)' 아래에 '경남 하동군'을 이어 적은 모양.
    // 첫 줄은 스스로 근무지라고 말하지만, 같은 칸에 곳만 적은 줄이 이어지면 그 목록의 첫 줄이다.
    const first = "근무지: 부산 남구 (본사)";
    const second = "경남 하동군";

    const { verdict } = await judgePosting(
      { posting: ["가나다발전(주) 체험형인턴 채용공고", first, `        ${second}`].join("\n"), condition: "location", asOf: AS_OF },
      {
        ask: fakeAsk([
          place("posting", "근무지", first, "부산", "남구"),
          place("posting", "근무지", second, "경남", "하동군"),
        ]),
      },
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toContain("지역이 여러 곳 적혀 있습니다(부산 남구, 경남 하동군)");
  });

  it("근무지라고 말하는 한 줄과 그 아래의 목록이 같은 칸에 있으면, 그 줄까지 목록으로 보고 ④로 묻는다", async () => {
    const stated = "근무지: 경기 성남시 분당구";
    const posting = [stated, "그 밖의 사업장", "- 서울 강남구", "- 부산 해운대구"].join("\n");

    const { verdict } = await judgePosting(
      { posting, condition: "location", asOf: AS_OF },
      {
        ask: fakeAsk([
          place("posting", "근무지", stated, "경기", "성남시 분당구"),
          place("posting", "근무지", "- 서울 강남구", "서울", "강남구"),
          place("posting", "근무지", "- 부산 해운대구", "부산", "해운대구"),
        ]),
      },
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toContain("지역이 여러 곳 적혀 있습니다(경기 성남시 분당구, 서울 강남구, 부산 해운대구)");
  });

  it("한 문장에 여러 곳을 적은 경우의 이유 글은 그대로다", async () => {
    const text = "근무지: 인천, 부산";

    const { verdict } = await judgePosting(
      { posting: text, condition: "location", asOf: AS_OF },
      {
        ask: fakeAsk([place("posting", "근무지", text, "인천", ""), place("posting", "근무지", text, "부산", "")]),
      },
    );

    expect(verdict.reason).toContain("공고의 근무지 문장 하나에 지역이 여러 곳 적혀 있습니다(인천, 부산)");
  });
});

describe("공고 판정 — 11-21 통화에서 정한 근무지 규칙", () => {
  const place = (where: string, text: string, sido: string, sigungu = "", source = "posting") => ({
    source,
    where,
    text,
    sido,
    sigungu,
    vague: "",
  });
  const judgeWith = async (posting: string, candidates: unknown[], facts: CompanyFact[] = []) =>
    (await judgePosting({ posting, condition: "location", asOf: AS_OF, facts }, { ask: fakeAsk(candidates) })).verdict;

  describe("이름 붙은 모집단위가 하나뿐이면 제목과 함께 평소처럼 본다 (#26 검토에서 찾음)", () => {
    it("제목은 시·도만, '모집분야' 바로 아래 근무지가 공식 본사와 같으면 ①이다", async () => {
      const title = "[경기] 생산관리 신입 채용";
      const detail = "근무지: 경기 성남시 분당구";
      const verdict = await judgeWith(
        [title, "모집분야: 생산관리", detail].join("\n"),
        [place("제목", title, "경기"), place("근무지", detail, "경기", "성남시 분당구")],
        [HQ],
      );

      expect(verdict.code).toBe("CONFIRMED");
    });

    it("제목과 '모집분야' 바로 아래 근무지가 다르면 ②다", async () => {
      const title = "[서울] 생산관리 신입 채용";
      const detail = "근무지: 경기 성남시 분당구";
      const verdict = await judgeWith(
        [title, "모집분야: 생산관리", detail].join("\n"),
        [place("제목", title, "서울"), place("근무지", detail, "경기", "성남시 분당구")],
      );

      expect(verdict.code).toBe("CONFLICT");
      expect(verdict.evidence.map((item) => item.text)).toEqual([title, detail]);
    });

    it("모집단위가 하나만 적힌 공고에서 상세 근무지 두 곳이 다르면 ②다 (#26: 그 게시본에 모집단위가 명시돼 있으면 같은 자리로 본다)", async () => {
      const first = "근무지: 서울 강남구";
      const second = "근무 장소는 부산 해운대구 사업장입니다.";
      const verdict = await judgeWith(
        ["모집분야: 개발", first, "복리후생: 4대 보험", second].join("\n"),
        [place("근무지", first, "서울", "강남구"), place("본문", second, "부산", "해운대구")],
      );

      expect(verdict.code).toBe("CONFLICT");
    });

    it("한 게시본에만 모집단위가 적혀 있고 두 게시본의 근무지가 다르면 ②다", async () => {
      const first = "근무지: 서울 강남구";
      const second = "근무지: 부산 해운대구";
      const { verdict } = await judgePosting(
        { posting: `모집분야: 영업\n${first}`, comparison: second, condition: "location", asOf: AS_OF },
        { ask: fakeAsk([place("근무지", first, "서울", "강남구"), place("근무지", second, "부산", "해운대구", "comparison")]) },
      );

      expect(verdict.code).toBe("CONFLICT");
    });
  });

  it("대괄호로 구분한 한 직무 안에 서로 다른 근무지가 명시되면 그 직무만 근거로 ②를 낸다", async () => {
    const seoul = "[개발] 근무지: 서울 강남구";
    const busan = "[개발] 근무지: 부산 해운대구";
    const daegu = "[영업] 근무지: 대구 중구";
    const verdict = await judgeWith([seoul, busan, daegu].join("\n"), [
      place("근무지", seoul, "서울", "강남구"),
      place("근무지", busan, "부산", "해운대구"),
      place("근무지", daegu, "대구", "중구"),
    ]);
    expect(verdict.code).toBe("CONFLICT");
    expect(verdict.evidence.map((item) => item.text)).toEqual([seoul, busan]);
  });

  it.each([
    ["[영업] 근무지: 대구 중구", "NO_EVIDENCE"],
    ["[영업]\n근무지: 대구 중구", "CONFLICT"],
  ])("근무지를 함께 쓴 대괄호와 독립된 직무 표제를 구분한다: %s", async (first, code) => {
    const second = "근무지: 부산 해운대구";
    const dev = "[개발] 근무지: 서울 강남구";
    const verdict = await judgeWith([first, second, dev].join("\n"), [
      place("근무지", "근무지: 대구 중구", "대구", "중구"),
      place("근무지", second, "부산", "해운대구"),
      place("근무지", dev, "서울", "강남구"),
    ]);
    expect(verdict.code).toBe(code);
  });

  describe("제목의 지역이 근무지 목록 어디와도 다르면 ② (안건 2)", () => {
    const head = "[대구] 영업직 채용";
    const title = place("제목", head, "대구");

    it("두 번째 게시본의 목록에 제목 지역이 있어도 기준 공고 안의 불일치는 남는다", async () => {
      const first = "근무지: 서울, 부산";
      const second = "근무지: 대구, 인천";
      const { verdict } = await judgePosting(
        { posting: [head, first].join("\n"), comparison: second, condition: "location", asOf: AS_OF },
        { ask: fakeAsk([title, place("근무지", first, "서울"), place("근무지", first, "부산"),
          place("근무지", second, "대구", "", "comparison"), place("근무지", second, "인천", "", "comparison")]) },
      );
      expect(verdict.code).toBe("CONFLICT");
      expect(verdict.evidence.every((item) => item.text !== second)).toBe(true);
    });

    it("AI가 목록의 '등'을 빼고 인용하면 원문 줄을 확인해 ④로 둔다", async () => {
      const excerpt = "서울, 부산";
      const verdict = await judgeWith([head, "근무지: 서울, 부산 등"].join("\n"), [
        title, place("근무지", excerpt, "서울"), place("근무지", excerpt, "부산"),
      ]);
      expect(verdict.code).toBe("NO_EVIDENCE");
    });

    it("근무지 아래 줄마다 적은 목록에도 같은 규칙을 쓴다", async () => {
      const lines = ["- 부산 남구 (본사)", "- 경남 하동군"];
      const verdict = await judgeWith(
        [head, "근무지", ...lines].join("\n"),
        [title, place("근무지", lines[0], "부산", "남구"), place("근무지", lines[1], "경남", "하동군")],
      );

      expect(verdict.code).toBe("CONFLICT");
      expect(verdict.reason).toContain("제목은 '대구'인데, 근무지에는 부산 남구, 경남 하동군만 적혀 있습니다.");
      expect(verdict.evidence.map((item) => item.text)).toEqual([head, ...lines]);
    });

    it("제목의 지역이 목록의 한 곳과 겹치면 ④다", async () => {
      const text = "근무지: 서울 또는 대구";
      const verdict = await judgeWith(
        [head, text].join("\n"),
        [title, place("근무지", text, "서울"), place("근무지", text, "대구")],
      );

      expect(verdict.code).toBe("NO_EVIDENCE");
      expect(verdict.reason).toContain("지역이 여러 곳 적혀 있습니다(서울, 대구)");
    });

    it("제목이 시·도만 적었고 목록에 그 시·도의 시·군이 있으면 ④다", async () => {
      const wide = "[경기] 생산직 채용";
      const text = "근무지: 경기 화성시, 충북 청주시";
      const verdict = await judgeWith(
        [wide, text].join("\n"),
        [place("제목", wide, "경기"), place("근무지", text, "경기", "화성시"), place("근무지", text, "충북", "청주시")],
      );

      expect(verdict.code).toBe("NO_EVIDENCE");
    });

    it("목록이 '등'으로 끝나 다른 곳도 있을 수 있으면 ④다", async () => {
      const text = "근무지: 서울, 부산 등";
      const verdict = await judgeWith(
        [head, text].join("\n"),
        [title, place("근무지", text, "서울"), place("근무지", text, "부산")],
      );

      expect(verdict.code).toBe("NO_EVIDENCE");
    });

    it("'영등포구'의 '등'은 다른 곳도 있다는 말이 아니다", async () => {
      const text = "근무지: 서울 영등포구 또는 부산 해운대구";
      const verdict = await judgeWith(
        [head, text].join("\n"),
        [title, place("근무지", text, "서울", "영등포구"), place("근무지", text, "부산", "해운대구")],
      );

      expect(verdict.code).toBe("CONFLICT");
    });

    it("근무지라고 말하지 않는 목록('배치 가능 지역')은 제목과 달라도 ④다", async () => {
      const text = "배치 가능 지역: 서울, 부산";
      const verdict = await judgeWith(
        [head, text].join("\n"),
        [title, place("본문", text, "서울"), place("본문", text, "부산")],
      );

      expect(verdict.code).toBe("NO_EVIDENCE");
    });

    it("목록 문장에 제목의 지역이 글자로 적혀 있으면 ④다 (AI가 그 곳을 빠뜨렸을 수 있다)", async () => {
      const text = "근무지: 서울, 부산, 대구";
      const verdict = await judgeWith(
        [head, text].join("\n"),
        [title, place("근무지", text, "서울"), place("근무지", text, "부산")],
      );

      expect(verdict.code).toBe("NO_EVIDENCE");
    });

    it("제목이 채용설명회 장소를 적은 것이면 ②로 알리지 않는다", async () => {
      const event = "[대구 채용설명회] 영업직 채용";
      const text = "근무지: 서울 또는 부산";
      const verdict = await judgeWith(
        [event, text].join("\n"),
        [place("제목", event, "대구"), place("근무지", text, "서울"), place("근무지", text, "부산")],
      );

      expect(verdict.code).toBe("NO_EVIDENCE");
      expect(verdict.reason).toContain("지역이 여러 곳 적혀 있습니다(서울, 부산)");
    });
  });

  describe("제목의 채용설명회·박람회 장소는 근무지로 보지 않는다 (안건 2)", () => {
    const GANGNAM_HQ: CompanyFact = { ...HQ, value: "서울특별시 강남구 ○○로 1" };

    it("제목 '[대구 채용설명회]'와 근무지 서울 강남구는 ②가 아니다. 근무지만으로 판정한다", async () => {
      const event = "[대구 채용설명회] 영업관리 채용";
      const detail = "근무지: 서울 강남구";
      const verdict = await judgeWith(
        [event, detail].join("\n"),
        [place("제목", event, "대구"), place("근무지", detail, "서울", "강남구")],
        [GANGNAM_HQ],
      );

      expect(verdict.code).toBe("CONFIRMED");
      expect(verdict.evidence.filter((item) => item.kind === "posting").map((item) => item.text)).toEqual([detail]);
    });

    it("괄호 안에 덧붙인 행사 안내('(온라인 채용설명회 별도 진행)')는 제목의 지역을 버리게 하지 않는다 (검토에서 찾음)", async () => {
      const head = "[대구] 영업관리 채용 (온라인 채용설명회 별도 진행)";
      const detail = "근무지: 서울 강남구";
      const verdict = await judgeWith(
        [head, detail].join("\n"),
        [place("제목", head, "대구"), place("근무지", detail, "서울", "강남구")],
        [GANGNAM_HQ],
      );

      expect(verdict.code).toBe("CONFLICT");
    });

    it("'설명회'가 없는 제목의 지역은 그대로 근무지 표기로 본다", async () => {
      const head = "[대구] 영업관리 채용";
      const detail = "근무지: 서울 강남구";
      const verdict = await judgeWith(
        [head, detail].join("\n"),
        [place("제목", head, "대구"), place("근무지", detail, "서울", "강남구")],
        [GANGNAM_HQ],
      );

      expect(verdict.code).toBe("CONFLICT");
    });
  });

  describe("AI가 문장의 지역을 다 읽지 못했을 수 있으면 ②를 내지 않는다 (안건 3)", () => {
    it("제목 [부산], 근무지 '서울 강남구 또는 부산 해운대구'에서 AI가 서울만 읽으면 ④다", async () => {
      const head = "[부산] 영업관리 채용";
      const text = "근무지: 서울 강남구 또는 부산 해운대구";
      const verdict = await judgeWith(
        [head, text].join("\n"),
        [place("제목", head, "부산"), place("근무지", text, "서울", "강남구")],
      );

      expect(verdict.code).toBe("NO_EVIDENCE");
      expect(verdict.reason).toContain("다른 문장의 지역(부산)도 함께 적혀 있습니다");
    });

    it.each([
      ["근무지: 부산 해운대구 (서울 아님)"],
      ["근무지: 부산 해운대구. 서울 근무는 불가합니다."],
      ["근무지: 부산 해운대구 (서울 제외)"],
    ])("그 지역이 아니라고 적힌 문장은 그대로 ②다: %s", async (text) => {
      const head = "[서울] 영업 담당 채용";
      const verdict = await judgeWith(
        [head, text].join("\n"),
        [place("제목", head, "서울"), place("근무지", text, "부산", "해운대구")],
      );

      expect(verdict.code).toBe("CONFLICT");
    });

    it.each([
      ["근무지: 서울 강남구 또는 부산 해운대구 (기숙사 없음)"],
      ["근무지: 서울 강남구 또는 부산 해운대구 (주차 불가)"],
      ["근무지: 서울 강남구 또는 부산 해운대구. 재택근무 불가"],
      ["근무지: 서울 강남구 또는 부산 해운대구 기숙사 없음"],
      ["근무지: 서울 강남구 또는 부산 [전근 없음]"],
      ["근무지: 서울 강남구 (부산 근무 불가자는 지원할 수 없음)"],
      ["근무지: 서울 강남구 (교육 기간 부산 근무 불가피)"],
      ["근무지: 서울 강남구. 부산 근무는 불가피합니다."],
    ])("지역 뒤에 그 지역과 상관없는 '없음'·'불가'가 와도 그 지역이 적힌 것으로 센다 (④): %s", async (text) => {
      const head = "[부산] 생산직 채용";
      const verdict = await judgeWith(
        [head, text].join("\n"),
        [place("제목", head, "부산"), place("근무지", text, "서울", "강남구")],
      );

      expect(verdict.code).toBe("NO_EVIDENCE");
      expect(verdict.reason).toContain("다른 문장의 지역(부산)도 함께 적혀 있습니다");
    });

    it("구 이름 뒤에 상관없는 '불가'가 와도 그 구가 적힌 것으로 센다 (④)", async () => {
      const head = "[서울 송파구] 매장 관리 채용";
      const text = "근무지: 서울 강남구 또는 송파구 (주차 불가)";
      const verdict = await judgeWith(
        [head, text].join("\n"),
        [place("제목", head, "서울", "송파구"), place("근무지", text, "서울", "강남구")],
      );

      expect(verdict.code).toBe("NO_EVIDENCE");
    });

    it.each([
      ["[경기 양주시] 물류센터 채용", "경기", "양주시", "근무지: 경기 남양주시 진접읍", "경기", "남양주시"],
      ["[대구 서구] 매장 직원 채용", "대구", "서구", "근무지: 대구 달서구 성서로 1", "대구", "달서구"],
      ["[부산 서구] 매장 직원 채용", "부산", "서구", "근무지: 부산 강서구 명지동", "부산", "강서구"],
      ["[인천 동구] 매장 직원 채용", "인천", "동구", "근무지: 인천 남동구 논현동", "인천", "남동구"],
      ["[부산 남구] 매장 직원 채용", "부산", "남구", "근무지: 강남구 테헤란로 1", "", "강남구"],
    ])(
      "다른 시·군·구 이름 안에 든 글자는 상대 쪽 지역으로 세지 않는다 (②): %s",
      async (head, sido, sigungu, text, textSido, written) => {
        const verdict = await judgeWith(
          [head, text].join("\n"),
          [place("제목", head, sido, sigungu), place("근무지", text, textSido, written)],
        );

        expect(verdict.code).toBe("CONFLICT");
      },
    );

    it.each([
      ["근무지: 서울시송파구·서울시강남구", "서울"],
      ["근무지: 서울송파구, 서울강남구", "서울"],
      ["근무지: 송파구및강남구", ""],
      ["근무지: 송파구 또는 강남구", ""],
    ])("띄어쓰기 없이 붙여 적었거나 시·도 없이 적은 상대 쪽 구 이름도 적힌 것으로 센다 (④): %s", async (text, textSido) => {
      const head = "[서울 강남구] 매장 관리 채용";
      const verdict = await judgeWith(
        [head, text].join("\n"),
        [place("제목", head, "서울", "강남구"), place("근무지", text, textSido, "송파구")],
      );

      expect(verdict.code).toBe("NO_EVIDENCE");
    });

    it("시·도가 서로 다른 것이 분명하면 이름만 같은 구는 상대 쪽 지역으로 세지 않는다 (②)", async () => {
      const head = "[서울 중구] 매장 관리 채용";
      const text = "근무지: 부산 중구 광복로 1";
      const verdict = await judgeWith(
        [head, text].join("\n"),
        [place("제목", head, "서울", "중구"), place("근무지", text, "부산", "중구")],
      );

      expect(verdict.code).toBe("CONFLICT");
    });

    it("같은 시·도 안에서 구가 다를 때도, 한 문장에 상대 쪽 구 이름이 적혀 있으면 ④다", async () => {
      const head = "[서울 송파구] 매장 관리 채용";
      const text = "근무지: 서울 강남구 또는 송파구";
      const verdict = await judgeWith(
        [head, text].join("\n"),
        [place("제목", head, "서울", "송파구"), place("근무지", text, "서울", "강남구")],
      );

      expect(verdict.code).toBe("NO_EVIDENCE");
    });

    it("같은 시·도 안에서 구가 다르고 상대 쪽 구 이름이 적혀 있지 않으면 ②다", async () => {
      const head = "[서울 송파구] 매장 관리 채용";
      const text = "근무지: 서울 강남구 테헤란로 1";
      const verdict = await judgeWith(
        [head, text].join("\n"),
        [place("제목", head, "서울", "송파구"), place("근무지", text, "서울", "강남구")],
      );

      expect(verdict.code).toBe("CONFLICT");
    });

    it("서로 다른 두 문장 가운데 한 쌍이라도 겹침 없이 어긋나면 ②다", async () => {
      const head = "[부산] 영업관리 채용";
      const mixed = "근무지: 서울 강남구 또는 부산 해운대구";
      const other = "근무 장소는 대전 유성구 연구소입니다.";
      const { verdict } = await judgePosting(
        { posting: [head, mixed].join("\n"), comparison: other, condition: "location", asOf: AS_OF },
        {
          ask: fakeAsk([
            place("제목", head, "부산"),
            place("근무지", mixed, "서울", "강남구"),
            place("본문", other, "대전", "유성구", "comparison"),
          ]),
        },
      );

      expect(verdict.code).toBe("CONFLICT");
    });
  });
});

describe("공고 판정 — 첫 줄", () => {
  it("경력 3년 이상만 받는 공고의 첫 줄은 '경력 3년 이상 필수'다", async () => {
    const posting = "회계 담당자 경력직 채용\n지원자격: 경력 3년 이상";
    const ask = fakeAsk([
      { source: "posting", where: "제목", text: "회계 담당자 경력직 채용", value: "경력만" },
      { source: "posting", where: "지원자격", text: "지원자격: 경력 3년 이상", value: "경력만" },
    ]);

    const { verdict } = await judgePosting({ posting, condition: "entry", asOf: AS_OF }, { ask });

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.headline).toBe("경력 3년 이상 필수");
  });

  it("인턴과 계약직이 함께 적히고 전환이 없으면 첫 줄은 '인턴·계약직 · 정규직 전환 없음'이다", async () => {
    const posting = "고용형태: 청년인턴(체험형)\n근무분야: 계약직\n정규직 전환 해당없음";
    const ask = fakeAsk([
      { source: "posting", where: "고용형태", text: "고용형태: 청년인턴(체험형)", value: "인턴", conversion: "" },
      { source: "posting", where: "본문", text: "근무분야: 계약직", value: "계약직", conversion: "" },
      { source: "posting", where: "본문", text: "정규직 전환 해당없음", value: "표기없음", conversion: "" },
    ]);

    const { verdict } = await judgePosting({ posting, condition: "employment", asOf: AS_OF }, { ask });

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.headline).toBe("인턴·계약직 · 정규직 전환 없음");
  });

  it("근무지 목록이면 첫 줄은 '{지역들} · 지원할 자리의 근무지를 확인해야 해요'이고 배정 방식도 묻는다", async () => {
    const text = "인천,부산,강원";
    const ask = fakeAsk(["인천", "부산", "강원"].map((sido) => ({
      source: "posting", where: "근무지", text, sido, sigungu: "", vague: "",
    })));

    const { verdict } = await judgePosting(
      { posting: `체험형인턴 채용\n근무지\n${text}`, condition: "location", asOf: AS_OF },
      { ask },
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.headline).toBe("인천·부산·강원 · 지원할 자리의 근무지를 확인해야 해요");
    expect(verdict.questions[1]).toBe("제가 지원하는 직무는 근무지를 선택할 수 있나요, 아니면 합격 후 배정되나요?");
  });

  it("월급이 두 해 최저임금 이상이면 첫 줄은 금액과 두 해의 결과다", async () => {
    const posting = "급여: 월 2,250,000원\n근무시간: 주 40시간 (09:00~18:00)";
    const ask = fakeAsk([
      { source: "posting", where: "급여", text: "급여: 월 2,250,000원", unit: "월급", amount: 2_250_000, weeklyHours: 0 },
      { source: "posting", where: "근무시간", text: "근무시간: 주 40시간 (09:00~18:00)", unit: "", amount: 0, weeklyHours: 40 },
    ]);

    const { verdict } = await judgePosting({ posting, condition: "pay", asOf: AS_OF }, { ask });

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.headline).toBe("월 2,250,000원 · 2026·2027년 최저임금 이상");
  });

  it("AI가 금액을 잘못 답해 판정하지 않으면 첫 줄은 '급여를 확인해야 해요'다", async () => {
    const posting = "급여: 연봉 3,000만원\n근무시간: 주 40시간";
    const ask = fakeAsk([
      { source: "posting", where: "급여", text: "급여: 연봉 3,000만원", unit: "연봉", amount: 35_000_000, weeklyHours: 0 },
    ]);

    const { verdict } = await judgePosting({ posting, condition: "pay", asOf: AS_OF }, { ask });

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.headline).toBe("급여를 확인해야 해요");
  });

  it("서로 다른 모집단위의 근무지면 첫 줄은 '지원할 모집단위의 근무지를 확인해야 해요'다", async () => {
    const posting = "[영업] 근무지: 서울 강남구\n[개발] 근무지: 부산 해운대구";
    const ask = fakeAsk([
      { source: "posting", where: "근무지", text: "근무지: 서울 강남구", sido: "서울", sigungu: "강남구", vague: "" },
      { source: "posting", where: "본문", text: "근무지: 부산 해운대구", sido: "부산", sigungu: "해운대구", vague: "" },
    ]);

    const { verdict } = await judgePosting({ posting, condition: "location", facts: [HQ], asOf: AS_OF }, { ask });

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.headline).toBe("지원할 모집단위의 근무지를 확인해야 해요");
  });

  it("근무지 문장에 시·도가 여러 개 적혀 ①을 막으면 첫 줄은 '근무지를 확인해야 해요'다", async () => {
    const place = "근무지: 서울과 부산 해운대구";
    const hq: CompanyFact = { ...HQ, value: "부산광역시 해운대구 ○○로 1" };
    const ask = fakeAsk([
      { source: "posting", where: "근무지", text: place, sido: "부산", sigungu: "해운대구", vague: "" },
    ]);

    const { verdict } = await judgePosting({ posting: place, condition: "location", facts: [hq], asOf: AS_OF }, { ask });

    expect(verdict.reason).toContain("시·도 이름이 여러 개 적혀 있습니다");
    expect(verdict.headline).toBe("근무지를 확인해야 해요");
  });

  it("AI가 지역을 읽어 내지 못한 근무지 문장이 있으면 첫 줄은 '근무지를 확인해야 해요'다", async () => {
    const ask = fakeAsk([
      { source: "posting", where: "제목", text: "[화성] 생산관리 신입", sido: "경기", sigungu: "화성시", vague: "" },
      { source: "posting", where: "근무지", text: "근무지: 경기 성남시 분당구", sido: "경기", sigungu: "성남시 분당구", vague: "" },
    ]);

    const { verdict } = await judgePosting(
      { posting: "[화성] 생산관리 신입\n근무지: 경기 성남시 분당구", condition: "location", facts: [HQ], asOf: AS_OF },
      { ask },
    );

    expect(verdict.reason).toContain("AI가 지역을 읽어 내지 못한 것이 있어");
    expect(verdict.headline).toBe("근무지를 확인해야 해요");
  });

  it("AI 호출이 실패하면 첫 줄은 '공고를 읽지 못했어요'다", async () => {
    const ask = vi.fn<AskModel>(async () => {
      throw new Error("AI API 오류: 529 overloaded_error");
    });

    const { verdict } = await judgePosting({ posting: POSTING, condition: "entry", asOf: AS_OF }, { ask });

    expect(verdict.headline).toBe("공고를 읽지 못했어요");
  });

  it("글이 너무 길면 첫 줄은 '글이 너무 길어요'다", async () => {
    const { verdict } = await judgePosting(
      { posting: "가".repeat(12_001), condition: "entry", asOf: AS_OF },
      { ask: fakeAsk([]) },
    );

    expect(verdict.headline).toBe("글이 너무 길어요");
  });
});

describe("공고 판정 — 첫 줄 (11-21 통화에서 정한 근무지 판정)", () => {
  const place = (where: string, text: string, sido: string, sigungu = "") => ({
    source: "posting",
    where,
    text,
    sido,
    sigungu,
    vague: "",
  });

  it("제목의 지역이 근무지 목록 어디와도 달라 ②면 첫 줄은 '근무지가 다르게 적혀 있어요'다", async () => {
    const head = "[대구] 영업직 채용";
    const text = "근무지: 서울 또는 부산";
    const { verdict } = await judgePosting(
      { posting: [head, text].join("\n"), condition: "location", asOf: AS_OF },
      { ask: fakeAsk([place("제목", head, "대구"), place("근무지", text, "서울"), place("근무지", text, "부산")]) },
    );

    expect(verdict.code).toBe("CONFLICT");
    expect(verdict.headline).toBe("근무지가 다르게 적혀 있어요");
  });

  it("AI가 문장의 지역을 덜 읽었을 수 있어 ④로 둔 판정의 첫 줄은 '근무지를 확인해야 해요'다", async () => {
    const head = "[부산] 영업관리 채용";
    const text = "근무지: 서울 강남구 또는 부산 해운대구";
    const { verdict } = await judgePosting(
      { posting: [head, text].join("\n"), condition: "location", asOf: AS_OF },
      { ask: fakeAsk([place("제목", head, "부산"), place("근무지", text, "서울", "강남구")]) },
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.headline).toBe("근무지를 확인해야 해요");
  });
});

describe("공고 판정 — 근무지 칸의 '전남광주' (실제 공고 30건에서 찾음)", () => {
  // 공공기관 채용정보는 2026-07-01에 생긴 시·도를 근무지 칸에 '전남광주'라고 적는다 (30건 가운데 4건).
  // 실제 호출에서 AI가 이 한 낱말을 '전남'과 '광주' 두 곳으로 나눠 답했다.
  const place = (text: string, sido: string) => ({ source: "posting", where: "근무지", text, sido, sigungu: "", vague: "" });
  const GWANGJU_HQ: CompanyFact = { ...HQ, value: "광주광역시 동구 ○○로 42" };
  const judgeWith = async (text: string, sidos: string[], facts: CompanyFact[] = []) =>
    (
      await judgePosting(
        { posting: ["직원 채용", "근무지", text].join("\n"), condition: "location", asOf: AS_OF, facts },
        { ask: fakeAsk(sidos.map((sido) => place(text, sido))) },
      )
    ).verdict;

  it("'전남광주'를 AI가 '전남'과 '광주'로 나눠 답해도 한 곳으로 본다", async () => {
    const verdict = await judgeWith("전남광주", ["전남", "광주"]);

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toContain("확인된 공식 주소가 없어 공고의 근무지를 대조하지 못했습니다.");
    expect(verdict.questions).toEqual(["공고에 적힌 전남광주통합특별시 근무지는 어떤 사업장인가요?"]);
  });

  it("나눠 답한 '전남광주'도 광주의 공식 사업장과 견줄 수 있다 ('목록에 없다'고 하지 않는다)", async () => {
    const split = await judgeWith("전남광주", ["전남", "광주"], [GWANGJU_HQ]);
    const whole = await judgeWith("전남광주", ["전남광주"], [GWANGJU_HQ]);

    expect(split.code).toBe("NOT_COMPARABLE");
    expect(split.reason).toBe(whole.reason);
    expect(split.reason).not.toContain("찾지 못했습니다");
  });

  it("'대구,부산,경기,전남광주'는 다섯 곳이 아니라 네 곳이다", async () => {
    const verdict = await judgeWith("대구,부산,경기,전남광주", ["대구", "부산", "경기", "전남", "광주"]);

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toContain("지역이 여러 곳 적혀 있습니다(대구, 부산, 경기, 전남광주통합특별시)");
  });

  it("'전남, 광주'처럼 따로 적은 두 이름은 합치지 않는다", async () => {
    const verdict = await judgeWith("전남, 광주", ["전남", "광주"]);

    expect(verdict.questions[0]).not.toContain("전남광주통합특별시 근무지는");
  });

  it("'전남광주' 뒤에 시·군·구가 붙어 있으면 건드리지 않는다", async () => {
    const text = "전남광주 나주시";
    const { verdict } = await judgePosting(
      { posting: ["직원 채용", "근무지", text].join("\n"), condition: "location", asOf: AS_OF },
      { ask: fakeAsk([{ source: "posting", where: "근무지", text, sido: "전남", sigungu: "나주시", vague: "" }]) },
    );

    expect(verdict.questions).toEqual(["공고에 적힌 전남 나주시 근무지는 어떤 사업장인가요?"]);
  });
});

describe("공고 판정 — 신입 조건의 모집단위 (11-22에 정함. 기준 문서 4-2 A)", () => {
  // 모집분야마다 경력 요건이 다른 정상 공고가 '신입이 지원할 수 있는지가 서로 다르게 적혀 있습니다'(②)로 나왔다
  // (모집분야 6곳·16곳인 긴 공고를 실제 AI로 돌려 찾음). 근무지·고용형태의 모집단위 원칙을 신입 조건에도 쓴다.
  const UNITS_REASON =
    "신입이 지원할 수 있는지가 모집단위마다 다르게 적혀 있습니다. 지원할 모집단위의 지원자격을 확인해 주세요.";
  const UNITS_QUESTION = "제가 지원하는 모집단위는 신입도 지원할 수 있나요?";
  const entry = (where: string, text: string, value: string, source = "posting") => ({ source, where, text, value });
  const judgeEntryOf = async (lines: string[], candidates: unknown[]) =>
    (await judgePosting({ posting: lines.join("\n"), condition: "entry", asOf: AS_OF }, { ask: fakeAsk(candidates) })).verdict;

  it("모집분야마다 경력 요건이 다르면 ②가 아니라 ④이고, 지원할 모집단위의 요건을 묻는다", async () => {
    const verdict = await judgeEntryOf(
      ["2026년 하반기 직원 공개채용", "모집분야: 영업", "지원자격: 신입 지원 가능", "모집분야: 물류", "지원자격: 관련 경력 2년 이상"],
      [entry("지원자격", "지원자격: 신입 지원 가능", "신입가능"), entry("지원자격", "지원자격: 관련 경력 2년 이상", "경력만")],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toBe(UNITS_REASON);
    expect(verdict.questions).toEqual([UNITS_QUESTION]);
    expect(verdict.headline).toBe("지원할 모집단위의 신입 지원 여부를 확인해야 해요");
    expect(verdict.evidence.map((item) => item.text)).toEqual(["지원자격: 신입 지원 가능", "지원자격: 관련 경력 2년 이상"]);
  });

  it.each([
    [["[영업]", "지원자격: 신입 지원 가능", "[물류]", "지원자격: 관련 경력 2년 이상"]],
    [["[모집분야] 영업", "[지원자격] 신입 지원 가능", "[모집분야] 물류", "[지원자격] 관련 경력 2년 이상"]],
    [["모집분야\t지원자격", "영업\t신입 지원 가능", "물류\t관련 경력 2년 이상"]],
  ])("대괄호 표제나 표의 행으로 나눈 모집단위도 같다 (④): %j", async (lines) => {
    const verdict = await judgeEntryOf(
      ["2026년 하반기 직원 공개채용", ...lines],
      [entry("지원자격", "신입 지원 가능", "신입가능"), entry("지원자격", "관련 경력 2년 이상", "경력만")],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toBe(UNITS_REASON);
  });

  it("대괄호 안의 지원자격 칸 이름('[자격사항]', '[경력사항]')은 모집단위가 아니다. 모집단위가 없는 공고의 불일치는 ②다 (#34 검토)", async () => {
    // 두 칸 이름을 모집단위로 읽으면 '모집단위마다 다르게 적혀 있습니다'(④)라는, 공고에 없는 모집단위를 말하는 이유가 나온다.
    const title = "경리 사무원 신입 채용";
    const verdict = await judgeEntryOf(
      [title, "[자격사항] 신입 지원 가능", "[경력사항] 회계 실무 경력 2년 이상"],
      [entry("제목", title, "신입가능"), entry("지원자격", "신입 지원 가능", "신입가능"), entry("지원자격", "회계 실무 경력 2년 이상", "경력만")],
    );

    expect(verdict.code).toBe("CONFLICT");
  });

  it.each(["경력사항", "경력조건", "경력 요건", "자격사항", "응시요건", "채용구분", "모집구분"])(
    "한 모집단위 안의 '[%s]' 칸은 그 모집단위에 딸린다. 그 안의 불일치는 ②다 (#34 검토)",
    async (label) => {
      const verdict = await judgeEntryOf(
        ["2026년 하반기 직원 공개채용", "[영업]", "지원자격: 신입 지원 가능", `[${label}]`, "경력: 3년 이상 필수"],
        [entry("지원자격", "지원자격: 신입 지원 가능", "신입가능"), entry("지원자격", "경력: 3년 이상 필수", "경력만")],
      );

      expect(verdict.code).toBe("CONFLICT");
    },
  );

  it.each([
    [["모집분야 | 채용구분", "영업 | 신입", "물류 | 경력"], ["영업 | 신입", "물류 | 경력"]],
    [["모집분야\t모집구분", "영업\t신입", "물류\t경력"], ["영업\t신입", "물류\t경력"]],
    [["모집분야 | 자격요건 및 우대사항", "영업 | 신입 지원 가능", "물류 | 관련 경력 2년 이상"], ["영업 | 신입 지원 가능", "물류 | 관련 경력 2년 이상"]],
  ])("표의 '채용구분'·'모집구분'·합친 자격 칸도 지원자격 열이다. 행마다 요건이 다르면 ④다 (#34 검토): %j", async (lines, quotes) => {
    const verdict = await judgeEntryOf(
      ["2026년 하반기 직원 공개채용", ...lines],
      [entry("지원자격", quotes[0], "신입가능"), entry("지원자격", quotes[1], "경력만")],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toBe(UNITS_REASON);
  });

  it.each([
    [["모집직종\t요양보호사 (자격증 소지자)", "지원자격\t신입 지원 가능", "경력\t관련 경력 1년 이상"]],
    [["직무\t경력직 회계", "지원자격\t신입 지원 가능", "경력\t관련 경력 1년 이상"]],
    [["모집분야 | 사무 (자격요건 확인 필수)", "지원자격 | 신입 지원 가능", "경력 | 관련 경력 1년 이상"]],
  ])("칸 이름과 값을 한 줄씩 적은 공고는 값에 '자격'·'경력'이 들어 있어도 표가 아니다. 불일치는 ②다 (#34 검토): %j", async (lines) => {
    // 값이 든 칸을 지원자격 열의 머리 칸으로 읽으면 아래 줄의 '지원자격', '경력'이 서로 다른 모집단위가 되어 ④가 된다.
    const verdict = await judgeEntryOf(
      ["요양보호사 채용", ...lines],
      [entry("지원자격", "신입 지원 가능", "신입가능"), entry("지원자격", "관련 경력 1년 이상", "경력만")],
    );

    expect(verdict.code).toBe("CONFLICT");
  });

  it.each([
    [["모집분야 | 참가자격", "영업 | 신입 지원 가능", "물류 | 관련 경력 2년 이상"], ["영업 | 신입 지원 가능", "물류 | 관련 경력 2년 이상"]],
    [["모집분야 | 경력사항", "영업 | 신입 지원 가능", "물류 | 관련 경력 2년 이상"], ["영업 | 신입 지원 가능", "물류 | 관련 경력 2년 이상"]],
    [["모집분야 | 경력", "영업 | 신입", "물류 | 2년 이상"], ["영업 | 신입", "물류 | 2년 이상"]],
  ])("칸 이름처럼 생긴 지원자격 열은 전과 같이 읽는다 (④): %j", async (lines, quotes) => {
    const verdict = await judgeEntryOf(
      ["2026년 하반기 직원 공개채용", ...lines],
      [entry("지원자격", quotes[0], "신입가능"), entry("지원자격", quotes[1], "경력만")],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toBe(UNITS_REASON);
  });

  it.each([
    [["모집분야 | 신입/경력 | 인원", "영업 | 신입 | 2명", "물류 | 경력 2년 이상 | 1명"], ["영업 | 신입", "물류 | 경력 2년 이상"]],
    [["모집분야\t신입·경력\t인원", "영업\t신입\t2명", "물류\t경력 2년 이상\t1명"], ["영업\t신입", "물류\t경력 2년 이상"]],
    [["모집분야 | 경력구분", "영업 | 신입", "물류 | 경력 2년 이상"], ["영업 | 신입", "물류 | 경력 2년 이상"]],
    [["모집부문 | 담당업무 | 경력여부", "영업 | 법인 영업 | 신입", "물류 | 창고 관리 | 경력 2년 이상"], ["법인 영업 | 신입", "창고 관리 | 경력 2년 이상"]],
    [["채용분야 | 경력/신입 구분", "영업 | 신입", "물류 | 경력 2년 이상"], ["영업 | 신입", "물류 | 경력 2년 이상"]],
  ])("표의 머리 칸이 '신입/경력'·'경력구분'이어도 지원자격 열로 읽는다 (④) (#34 세 번째 검토): %j", async (lines, quotes) => {
    const verdict = await judgeEntryOf(
      ["2026년 하반기 직원 공개채용", ...lines],
      [entry("지원자격", quotes[0], "신입가능"), entry("지원자격", quotes[1], "경력만")],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toBe(UNITS_REASON);
  });

  it.each([
    [["직무\t신입/경력", "지원자격\t신입 지원 가능", "경력사항\t관련 경력 1년 이상"], ["신입 지원 가능", "관련 경력 1년 이상"]],
    [["모집분야 | 경력", "지원자격 | 신입 지원 가능", "경력사항 | 관련 경력 1년 이상"], ["신입 지원 가능", "관련 경력 1년 이상"]],
    [["채용분야 | 신입/경력", "", "지원자격 | 신입 지원 가능", "경력요건 | 관련 경력 1년 이상"], ["신입 지원 가능", "관련 경력 1년 이상"]],
  ])("칸 이름과 값을 한 줄씩 적은 공고는 값이 '신입/경력'·'경력'이어도 표가 아니다. 불일치는 ②다: %j", async (lines, quotes) => {
    // 머리 줄처럼 보이는 줄 바로 아래가 '지원자격 | …' 같은 칸 이름·값 줄이면 표가 아니다.
    const verdict = await judgeEntryOf(
      ["사무직 채용", ...lines],
      [entry("지원자격", quotes[0], "신입가능"), entry("지원자격", quotes[1], "경력만")],
    );

    expect(verdict.code).toBe("CONFLICT");
  });

  it.each([
    [["모집분야 | 지원자격(필수) | 우대사항", "영업 | 신입 지원 가능 | 운전면허", "물류 | 관련 경력 2년 이상 | 지게차 자격"], ["신입 지원 가능", "관련 경력 2년 이상"]],
    [["모집분야(직무)\t자격요건 (필수)", "영업\t신입 지원 가능", "물류\t관련 경력 2년 이상"], ["영업\t신입 지원 가능", "물류\t관련 경력 2년 이상"]],
    [["채용분야 | 인원 | 신입/경력 (택1)", "영업 | 2명 | 신입", "물류 | 1명 | 경력 2년 이상"], ["2명 | 신입", "1명 | 경력 2년 이상"]],
  ])("머리 칸에 괄호 설명이 붙어 있어도 지원자격 열로 읽는다 (④) (#34 검토, CodeRabbit): %j", async (lines, quotes) => {
    const verdict = await judgeEntryOf(
      ["2026년 하반기 직원 공개채용", ...lines],
      [entry("지원자격", quotes[0], "신입가능"), entry("지원자격", quotes[1], "경력만")],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toBe(UNITS_REASON);
  });

  it.each([
    [["직무 | 신입/경력", "학력 | 대졸 이상", "지원자격 | 신입 지원 가능", "경력사항 | 관련 경력 1년 이상"]],
    [["모집분야 | 경력", "연령 | 무관", "지원자격 | 신입 지원 가능", "경력사항 | 관련 경력 1년 이상"]],
    [["직무 | 경력 (3년 이상)", "자격증 | 운전면허", "지원자격 | 신입 지원 가능", "경력사항 | 관련 경력 1년 이상"]],
    [["모집부문 | 신입·경력", "경력 | 관련 경력 1년 이상", "지원자격 | 신입 지원 가능"]],
    [["모집부문 | 신입·경력", "학력 | 대졸 이상", "지원자격 | 신입 지원 가능", "경력 | 관련 경력 1년 이상"]],
    [["모집부문 | 신입·경력", "인원 | 1명", "지원자격 | 신입 지원 가능", "경력사항 | 관련 경력 1년 이상"]],
    [["채용분야 | 경력", "전공 | 무관", "지원자격 | 신입 지원 가능", "경력사항 | 관련 경력 1년 이상"]],
    // 아래 줄의 칸 이름에 괄호 설명이 붙은 것 (#34 다섯 번째 검토)
    [["직무 | 신입/경력", "지원자격(필수) | 신입 지원 가능", "경력사항 | 관련 경력 1년 이상"]],
    [["직무 | 신입/경력", "학력 (필수) | 대졸 이상", "지원자격 | 신입 지원 가능", "경력사항 | 관련 경력 1년 이상"]],
  ])("값이 열 이름 같은 칸 아래가 '학력'·'연령'·'자격증' 칸이어도 표가 아니다. 불일치는 ②다 (#34 검토, CodeRabbit): %j", async (lines) => {
    const verdict = await judgeEntryOf(
      ["사무직 채용", ...lines],
      [entry("지원자격", "신입 지원 가능", "신입가능"), entry("지원자격", "관련 경력 1년 이상", "경력만")],
    );

    expect(verdict.code).toBe("CONFLICT");
  });

  it("여러 모집단위에 똑같이 적힌 '신입 지원 가능'과 한 모집단위의 '경력 3년 이상'도 ④다", async () => {
    const verdict = await judgeEntryOf(
      [
        "직원 공개채용",
        ...["영업", "사무", "고객지원"].flatMap((role) => [`모집분야: ${role}`, "지원자격: 신입 지원 가능"]),
        "모집분야: 연구",
        "지원자격: 관련 경력 3년 이상",
      ],
      [entry("지원자격", "지원자격: 신입 지원 가능", "신입가능"), entry("지원자격", "지원자격: 관련 경력 3년 이상", "경력만")],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toBe(UNITS_REASON);
  });

  it("제목은 '신입'인데 모든 모집단위가 경력만 받으면 ②다 (어느 모집단위에 지원해도 어긋난다)", async () => {
    const title = "2026년 신입사원 공개채용";
    const verdict = await judgeEntryOf(
      [title, "모집분야: 영업", "지원자격: 경력 3년 이상 (영업)", "모집분야: 물류", "지원자격: 경력 2년 이상 (물류)"],
      [
        entry("제목", title, "신입가능"),
        entry("지원자격", "지원자격: 경력 3년 이상 (영업)", "경력만"),
        entry("지원자격", "지원자격: 경력 2년 이상 (물류)", "경력만"),
      ],
    );

    expect(verdict.code).toBe("CONFLICT");
  });

  it.each([[["연구"]], [["연구", "물류"]]])("경력 요건을 밝히지 않은 자리가 있으면 공통 제목과의 충돌을 단정하지 않는다 (%j)", async (roles) => {
    const title = "2026년 신입사원 공개채용";
    const requirement = "지원자격: 경력 3년 이상";
    const verdict = await judgeEntryOf(
      [title, "모집분야: 영업", "지원자격: 학력 무관", ...roles.flatMap((role) => [`모집분야: ${role}`, requirement])],
      [entry("제목", title, "신입가능"), entry("지원자격", requirement, "경력만")],
    );
    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toContain("경력 요건이 적혀 있지 않은 모집단위");
    expect(verdict.questions).toEqual([UNITS_QUESTION]);
  });

  it.each(["채용 프로세스", "사업 소개", "이런 분과 일하고 싶어요"])("안내 표제 [%s]만으로 경력 표기가 빈 모집단위를 만들지 않는다", async (section) => {
    const title = "신입사원 공개채용";
    const require = "지원자격: 경력 3년 이상";
    const verdict = await judgeEntryOf(
      [title, "[연구개발]", require, `[${section}]`, "서류전형 후 면접 진행"],
      [entry("제목", title, "신입가능"), entry("지원자격", require, "경력만")],
    );
    expect(verdict.code).toBe("CONFLICT");
  });

  it.each([
    [["[모집분야] 영업", "지원자격: 학력 무관", "[모집분야] 연구", "지원자격: 경력 3년 이상"]],
    [["모집분야 | 지원자격", "영업 | 학력 무관", "연구 | 경력 3년 이상"]],
    [["[영업]", "지원자격: 학력 무관", "[연구]", "지원자격: 경력 3년 이상"]],
    [["[영업]", "담당업무: 국내 영업", "[연구]", "지원자격: 경력 3년 이상"]],
    [["[영업]", "- 학력 무관", "[연구]", "- 관련 경력 3년 이상"]],
    [["[영업]", "■ 지원자격: 학력 무관", "[연구]", "■ 지원자격: 경력 3년 이상"]],
    [["[영업]", "자격 요건", "학력 무관", "[연구]", "자격 요건", "경력 3년 이상"]],
    [["[영업]", "지원자격 | 학력 무관", "[연구]", "지원자격 | 경력 3년 이상"]],
    [["[영업]", "| 지원자격 | 학력 무관 |", "[연구]", "| 지원자격 | 경력 3년 이상 |"]],
    [["[영업]", "지원자격\t학력 무관", "[연구]", "지원자격\t경력 3년 이상"]],
    [["[영업]", "1) 【지원자격】 학력 무관", "[연구]", "1) 【지원자격】 경력 3년 이상"]],
  ])("자리나 자격 칸을 명시한 모집단위는 경력 표기가 없어도 센다 (%j)", async (rows) => {
    const title = "신입사원 공개채용";
    const verdict = await judgeEntryOf([title, ...rows], [
      entry("제목", title, "신입가능"), entry("지원자격", "경력 3년 이상", "경력만"),
    ]);
    expect(verdict.code).toBe("NO_EVIDENCE");
  });

  it("두 게시본이 같은 영업 자리를 칸 이름과 대괄호로 각각 적어도 그 자리의 충돌은 ②다", async () => {
    const allow = "지원자격: 신입 지원 가능";
    const required = "지원자격: 경력 3년 이상";
    const { verdict } = await judgePosting({
      posting: ["직원 모집", "모집분야: 영업", allow, "모집분야: 기획", "지원자격: 학력 무관"].join("\n"),
      comparison: ["직원 모집", "[영업]", required].join("\n"),
      condition: "entry", asOf: AS_OF,
    }, { ask: fakeAsk([entry("지원자격", allow, "신입가능"), entry("지원자격", required, "경력만", "comparison")]) });
    expect(verdict.code).toBe("CONFLICT");
    expect(verdict.evidence.map((item) => item.text)).toEqual([allow, required]);
  });

  it("신입과 경력을 별도 모집단위로 표시한 공고는 어느 자리에 지원할지 묻는다", async () => {
    const allow = "지원자격: 신입 지원 가능";
    const required = "지원자격: 경력 2년 이상";
    const result = await judgeEntryOf(["직원 모집", "[신입]", allow, "[경력]", required], [
      entry("지원자격", allow, "신입가능"), entry("지원자격", required, "경력만"),
    ]);
    expect(result.code).toBe("NO_EVIDENCE");
    expect(result.questions).toEqual([UNITS_QUESTION]);
  });

  it.each(["신입/경력", "경력·신입", "신입 또는 경력", "신입 및 경력", "신입+경력", "신입, 경력"])("공통 채용구분 %s는 직무별 지원자격과 함께 적을 수 있다", async (category) => {
    const roles = ["모집분야: 영업", "지원자격: 신입 지원 가능", "모집분야: 연구", "지원자격: 관련 경력 3년 이상"];
    const overview = ["[공통사항]", `채용구분: ${category}`];
    for (const rows of [[...overview, ...roles], [...roles, ...overview]]) {
      const result = await judgeEntryOf(["직원 공개채용", ...rows], [
        entry("지원자격", overview[1], "신입가능"), entry("지원자격", roles[1], "신입가능"), entry("지원자격", roles[3], "경력만"),
      ]);
      expect(result.code).toBe("NO_EVIDENCE");
      expect(result.questions).toEqual([UNITS_QUESTION]);
    }
  });

  it.each(["[우대사항]", "우대사항:", "[연구직 우대조건]", "[이런 분이면 더 좋아요]", "[플러스 역량]"])("제목만 옮겼을 때 %s 아래 경력을 필수 요건으로 채우지 않는다", async (section) => {
    const title = "신입사원 공개채용";
    const result = await judgeEntryOf([title, "[영업]", "- 학력 무관", "[연구]", section, "- 경력 3년 이상"], [entry("제목", title, "신입가능")]);
    expect(result.code).toBe("CONFIRMED");
    expect(result.evidence.map((item) => item.text)).toEqual([title]);
  });

  it("공통 우대사항 아래 직무별로 적힌 경력은 제목과 비교할 필수 경력이 아니다", async () => {
    const title = "신입사원 공개채용";
    const result = await judgeEntryOf([title, "[우대사항]", "[영업]", "- 학력 무관", "[연구]", "- 경력 3년 이상"], [entry("제목", title, "신입가능")]);
    expect(result.code).toBe("CONFIRMED");
  });

  it.each(["", "[공통사항]"])("모든 모집분야의 필수 경력과 한 직무의 신입 허용이 충돌하면 두 원문을 보여 준다 (%j)", async (heading) => {
    const allow = "지원자격: 신입 지원 가능";
    const common = "모든 모집분야 공통 지원자격: 경력 3년 이상";
    const rows = ["직원 모집", "[영업]", allow, "[물류]", "지원자격: 경력 2년 이상", heading, common];
    const result = await judgeEntryOf(rows, [
      entry("지원자격", allow, "신입가능"), entry("지원자격", "경력 2년 이상", "경력만"), entry("지원자격", common, "경력만"),
    ]);
    expect(result.code).toBe("CONFLICT");
    expect(result.evidence.map((item) => item.text)).toEqual([allow, common]);
  });

  it.each([", ", "，", "\n"])("이름을 붙인 칸들의 구분자 %j가 달라도 원문 인용과 직무가 일치한다", async (separator) => {
    const allow = "신입 지원 가능";
    const require = "관련 경력 2년 이상";
    const roles = [`모집분야: 영업${separator}지원자격: ${allow}`, `모집분야: 물류${separator}지원자격: ${require}`];
    for (const quotes of [[allow, require], roles]) {
      const result = await judgeEntryOf(["직원 모집", roles.join(separator)], [
        entry("지원자격", quotes[0], "신입가능"), entry("지원자격", quotes[1], "경력만"),
      ]);
      expect(result.code).toBe("NO_EVIDENCE");
      expect(result.evidence.map((item) => item.text)).toEqual(quotes);
    }
    const combined = roles.join(separator);
    const spanning = await judgeEntryOf(["직원 모집", combined], [
      entry("지원자격", combined, "신입가능"), entry("지원자격", combined, "경력만"),
    ]);
    expect(spanning.code).toBe("NO_EVIDENCE");
    const same = await judgeEntryOf(["직원 모집", roles[0], `모집분야: 영업${separator}지원자격: ${require}`], [
      entry("지원자격", allow, "신입가능"), entry("지원자격", require, "경력만"),
    ]);
    expect(same.code).toBe("CONFLICT");
  });

  it.each(["학력: 무관", "학력: 대졸 이상", "학력사항 | 무관", "[학력조건] 학사 이상", "전공: 경제학", "자격증: 운전면허"])("직무별 학력·전공·자격증 칸도 자리가 있다는 근거로 센다 (%s)", async (field) => {
    const title = "신입사원 공개채용";
    const required = "지원자격: 경력 3년 이상";
    const result = await judgeEntryOf([title, "[영업]", field, "[연구]", required], [
      entry("제목", title, "신입가능"), entry("지원자격", required, "경력만"),
    ]);
    expect(result.code).toBe("NO_EVIDENCE");
    expect(result.reason).toContain("경력 요건이 적혀 있지 않은 모집단위");
  });

  it.each(["[공통]", "[공통사항]", "■ 【공통사항】"])("전체 지원자격 %s와 제목이 어긋나면 모집단위가 여럿이어도 ②다", async (heading) => {
    const title = "신입사원 공개채용";
    const require = "지원자격: 관련 경력 3년 이상";
    const verdict = await judgeEntryOf(
      [title, "모집분야: 영업", "담당업무: 국내 영업", "모집분야: 연구", "담당업무: 연구 개발", heading, require],
      [entry("제목", title, "신입가능"), entry("지원자격", require, "경력만")],
    );
    expect(verdict.code).toBe("CONFLICT");
    expect(verdict.evidence.map((item) => item.text)).toEqual([title, require]);
  });

  it.each([
    "지원자격\t관련 경력 3년 이상", "지원자격(필수): 관련 경력 3년 이상", "전체 직무: 관련 경력 3년 이상",
    "지원자격: 관련 경력 3년 이상인 분", "지원자격: 경력 3년 이상자", "지원자격: 3년 이상 경력자",
    "지원자격: 경력 3년 이상 지원 가능", "지원자격: 경력이 3년 이상이신 분",
    "지원자격: 관련 경력 3~5년", "지원자격: 관련 경력 3～5년", "지원자격: 3년 이상의 경력을 가진 분",
    "지원자격: 경력 3년 이상 소지자", "지원자격: 관련 경력 3년 이상을 지닌 분",
  ])("전체 자격을 칸으로 적은 공고에서도 공통 경력을 읽는다 (%s)", async (requirement) => {
    const title = "신입사원 공개채용";
    const verdict = await judgeEntryOf(
      [title, "모집분야: 영업", "모집분야: 연구", "[공통사항]", requirement],
      [entry("제목", title, "신입가능"), entry("지원자격", requirement.split(/[:：\t]/).at(-1)!.trim(), "경력만")],
    );
    expect(verdict.code).toBe("CONFLICT");
  });

  it("공통 자격과 한 직무의 명시적인 요건이 어긋나면 해당 문장으로 ②다", async () => {
    const allow = "지원자격: 신입 지원 가능";
    const require = "지원자격: 경력 3년 이상";
    const verdict = await judgeEntryOf(
      ["직원 채용", "모집분야: 영업", allow, "모집분야: 연구", "담당업무: 연구 개발", "[공통사항]", "[지원자격]", require],
      [entry("지원자격", allow, "신입가능"), entry("지원자격", require, "경력만")],
    );
    expect(verdict.code).toBe("CONFLICT");
    expect(verdict.evidence.map((item) => item.text)).toEqual([allow, require]);
  });

  it.each(["※ 연구직은 관련 경력 3년 이상", "연구직: 관련 경력 3년 이상", "지원자격: 연구직은 관련 경력 3년 이상", "지원자격: 관련 경력 3년 이상 (연구직만)"])("공통사항 안에서도 한 직무에만 붙인 요건은 전체에 적용하지 않는다 (%s)", async (require) => {
    const title = "신입사원 공개채용";
    const verdict = await judgeEntryOf(
      [title, "모집분야: 영업", "담당업무: 국내 영업", "모집분야: 연구", "담당업무: 연구 개발", "[공통사항]", "지원자격: 학사 이상", require],
      [entry("제목", title, "신입가능"), entry("지원자격", require, "경력만")],
    );
    expect(verdict.code).toBe("NO_EVIDENCE");
  });

  it.each([
    ["연구개발", "※ 연구원은 관련 경력 3년 이상"],
    ["R&D", "연구 지원자는 관련 경력 3년 이상"],
    ["소프트웨어 개발", "지원자격: 개발팀은 관련 경력 3년 이상"],
    ["소프트웨어 개발", "지원자격: 경력 3년 이상 (개발자 대상)"],
  ])("모집분야와 호칭이 달라도 일부 직무 자격을 공통으로 보지 않는다 (%s, %s)", async (role, requirement) => {
    const title = "신입사원 공개채용";
    const verdict = await judgeEntryOf(
      [title, "모집분야: 영업", "담당업무: 국내 영업", `모집분야: ${role}`, "[공통사항]", "지원자격: 학사 이상", requirement],
      [entry("제목", title, "신입가능"), entry("지원자격", requirement, "경력만")],
    );
    expect(verdict.code).toBe("NO_EVIDENCE");
  });

  it("공통 안내가 끝나고 새 직무가 시작되면 그 직무의 요건만으로 전체 충돌을 만들지 않는다", async () => {
    const title = "신입사원 공개채용";
    const require = "지원자격: 경력 3년 이상";
    const verdict = await judgeEntryOf(
      [title, "모집분야: 영업", "[공통사항]", "학력 무관", "모집분야: 연구", require],
      [entry("제목", title, "신입가능"), entry("지원자격", require, "경력만")],
    );
    expect(verdict.code).toBe("NO_EVIDENCE");
  });

  it("경력 요건이 빈 자리가 있어도 다른 한 자리 안의 두 요건이 충돌하면 그 두 줄로 ②다", async () => {
    const allow = "지원자격: 신입 지원 가능";
    const require = "지원자격: 관련 경력 3년 이상";
    const verdict = await judgeEntryOf(
      ["직원 채용", "모집분야: 영업", "지원자격: 학력 무관", "모집분야: 연구", allow, require],
      [entry("지원자격", allow, "신입가능"), entry("지원자격", require, "경력만")],
    );
    expect(verdict.code).toBe("CONFLICT");
    expect(verdict.evidence.map((item) => item.text)).toEqual([allow, require]);
  });

  it("제목은 '신입'이고 모집단위 한 곳만 경력을 요구하면 ④다 (제목이 모든 모집단위와 어긋나지는 않는다)", async () => {
    const title = "2026년 신입사원 공개채용";
    const verdict = await judgeEntryOf(
      [title, "모집분야: 영업", "지원자격: 신입 지원 가능", "모집분야: 연구", "지원자격: 관련 경력 3년 이상"],
      [
        entry("제목", title, "신입가능"),
        entry("지원자격", "지원자격: 신입 지원 가능", "신입가능"),
        entry("지원자격", "지원자격: 관련 경력 3년 이상", "경력만"),
      ],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toBe(UNITS_REASON);
  });

  it("한 모집단위 안의 두 줄이 어긋나면 그 두 줄을 근거로 ②다", async () => {
    const verdict = await judgeEntryOf(
      ["직원 채용", "모집분야: 영업", "지원자격: 신입 지원 가능", "지원자격: 영업 경력 3년 이상 필수", "모집분야: 물류", "지원자격: 경력 무관"],
      [
        entry("지원자격", "지원자격: 신입 지원 가능", "신입가능"),
        entry("지원자격", "지원자격: 영업 경력 3년 이상 필수", "경력만"),
        entry("지원자격", "지원자격: 경력 무관", "무관"),
      ],
    );

    expect(verdict.code).toBe("CONFLICT");
    expect(verdict.evidence.map((item) => item.text)).toEqual(["지원자격: 신입 지원 가능", "지원자격: 영업 경력 3년 이상 필수"]);
  });

  it("모집단위가 하나뿐이거나 없으면 전과 같이 ②다 (제목은 신입, 지원자격은 경력)", async () => {
    const title = "회계 담당자 신입 채용";
    const one = await judgeEntryOf(
      [title, "모집분야: 회계", "지원자격: 경력 3년 이상"],
      [entry("제목", title, "신입가능"), entry("지원자격", "지원자격: 경력 3년 이상", "경력만")],
    );
    const none = await judgeEntryOf(
      [title, "지원자격: 경력 3년 이상"],
      [entry("제목", title, "신입가능"), entry("지원자격", "지원자격: 경력 3년 이상", "경력만")],
    );

    expect(one.code).toBe("CONFLICT");
    expect(none.code).toBe("CONFLICT");
  });

  it("직급마다 경력을 요구하는 줄이 모집단위 표제 없이 적혀 있으면 전과 같이 ②다 (실제 공고 05번의 모양)", async () => {
    const verdict = await judgeEntryOf(
      ["연구직 채용", "채용구분: 신입+경력", "응시자격", "선임연구원: 박사학위 취득 후 2년 이상 경력이 있는 자", "연구원: 석사학위 취득 후 2년 이상 경력이 있는 자"],
      [
        entry("지원자격", "채용구분: 신입+경력", "신입가능"),
        entry("지원자격", "선임연구원: 박사학위 취득 후 2년 이상 경력이 있는 자", "경력만"),
        entry("지원자격", "연구원: 석사학위 취득 후 2년 이상 경력이 있는 자", "경력만"),
      ],
    );

    expect(verdict.code).toBe("CONFLICT");
  });

  it("모든 모집단위가 경력만 받으면 전과 같이 ①이다", async () => {
    const verdict = await judgeEntryOf(
      ["경력직 채용", "모집분야: 영업", "지원자격: 경력 3년 이상 (영업)", "모집분야: 물류", "지원자격: 경력 3년 이상 (물류)"],
      [entry("지원자격", "지원자격: 경력 3년 이상 (영업)", "경력만"), entry("지원자격", "지원자격: 경력 3년 이상 (물류)", "경력만")],
    );

    expect(verdict.code).toBe("CONFIRMED");
  });
});

describe("공고 판정 — '무기계약직'과 '계약직'·'인턴'이 따로 적힌 공고의 모집단위 (11-22 두 사람이 정함)", () => {
  const UNITS_REASON =
    "고용형태가 모집단위마다 다르게 적혀 있습니다. 어느 형태가 지원할 모집단위에 적용되는지 공고만으로 확인할 수 없습니다.";
  const STAGE_HEADLINE = "입사할 때의 고용형태를 확인해야 해요";
  const form = (where: string, text: string, value: string) => ({ source: "posting", where, text, value, conversion: "" });
  const judgeForms = async (lines: string[], candidates: unknown[]) =>
    (await judgePosting({ posting: lines.join("\n"), condition: "employment", asOf: AS_OF }, { ask: fakeAsk(candidates) })).verdict;

  it.each([
    ["모집분야: 시설", "모집분야: 연구"],
    ["[시설]", "[연구]"],
  ])("형태를 밝히지 않은 연구직까지 무기계약직으로 확정하지 않는다 (%s)", async (facility, research) => {
    const lines = ["정규직 채용", facility, "고용형태: 무기계약직", research, "담당업무: 자료 분석"];
    const verdict = await judgeForms(lines, [form("제목", lines[0], "정규직"), form("고용형태", lines[2], "무기계약직")]);
    expect(verdict.code).toBe("NO_EVIDENCE");
  });

  it.each([
    ["[인재상]", "도전하는 사람", "모집분야: 시설관리", "고용형태: 무기계약직"],
    ["모집분야: 시설관리", "고용형태: 무기계약직", "[인재상]", "도전하는 사람"],
    ["[함께하는 방법]", "모집 안내", "[모집분야] 시설관리", "고용형태: 무기계약직"],
    ["[모집분야] 시설관리", "고용형태: 무기계약직", "[면접 전 참고]", "온라인으로 진행"],
    ["[회사 소개]", "회사 개요", "모집분야: 시설관리", "고용형태: 무기계약직", "[면접 안내]", "대면 면접"],
  ])("모집분야 앞뒤의 공고 안내를 다른 자리로 세지 않는다 (%s)", async (...body) => {
    const title = "정규직 직원 채용";
    const verdict = await judgeForms([title, ...body], [form("제목", title, "정규직"), form("고용형태", "고용형태: 무기계약직", "무기계약직")]);
    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.headline).toBe("무기계약직");
  });

  it.each(["모집분야: 영업", "[모집분야] 영업"])("영업 안에서 신입에만 적은 무기계약직은 경력까지 확정하지 않는다 (%s)", async (role) => {
    const title = "정규직 채용";
    const term = "고용형태: 무기계약직";
    const verdict = await judgeForms([title, role, "[신입]", term, "[경력]", "자격: 3년 이상"], [
      form("제목", title, "정규직"), form("고용형태", term, "무기계약직"),
    ]);
    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toBe(UNITS_REASON);
  });

  it.each(["모집분야: 영업", "[모집분야] 영업"])("직무 아래 표에 명시한 두 행만 실제 모집단위로 센다 (%s)", async (role) => {
    const title = "정규직 채용";
    const head = "직무 | 고용형태";
    const formText = "무기계약직";
    const marks = [form("제목", title, "정규직"), form("고용형태", formText, "무기계약직")];
    expect((await judgeForms([title, role, head, "내근 | 무기계약직", "외근 | 무기계약직"], marks)).code).toBe("CONFIRMED");
    expect((await judgeForms([title, role, head, "내근 | 무기계약직", "외근 | 미정"], marks)).code).toBe("NO_EVIDENCE");
  });

  it.each(["계", "합 계", "소계", "총계"])("표의 인원 합계 행 %s는 고용형태를 밝히지 않은 자리가 아니다", async (total) => {
    const title = "정규직 채용";
    const marks = [form("제목", title, "정규직"), form("고용형태", "무기계약직", "무기계약직")];
    for (const row of [total + " | | 2명", total + "\t2명"]) {
      const lines = [title, "모집분야\t고용형태\t인원", "시설관리\t무기계약직\t2명", row];
      const verdict = await judgeForms(lines, marks);
      expect(verdict.code).toBe("CONFIRMED");
      expect(verdict.headline).toBe("무기계약직");
    }
  });

  it.each([false, true])("원문이 모든 모집단위의 형태로 명시하면 마지막 직무에만 적용하지 않는다 (부분 인용 %s)", async (partial) => {
    const title = "정규직 직원 채용";
    const regular = "고용형태: 정규직";
    const common = "모든 모집단위 고용형태: 무기계약직";
    const verdict = await judgeForms([title, "[모집분야] 시설", regular, "[모집분야] 연구", regular, "[공통사항]", common],
      [form("제목", title, "정규직"), form("고용형태", regular, "정규직"), form("고용형태", partial ? "무기계약직" : common, "무기계약직")]);
    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.headline).toBe("무기계약직");
  });

  it.each(["모집분야: 영업", "[모집분야] 영업"])("영업 전체 표기는 영업의 하위 직무에만 적용한다 (%s)", async (role) => {
    const title = "정규직 채용";
    const common = "영업 전체 고용형태: 무기계약직";
    const marks = [form("제목", title, "정규직"), form("고용형태", "무기계약직", "무기계약직")];
    const lines = [title, role, common, "직무 | 고용형태", "내근 | 상동", "외근 | 상동"];
    const verdict = await judgeForms(lines, marks);
    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.headline).toBe("무기계약직");
    expect((await judgeForms([...lines, "모집분야: 연구", "자격: 학사"], marks)).code).toBe("NO_EVIDENCE");
  });

  it("공통 제목의 무기계약직은 정규직과 무기계약직을 각각 적은 두 직무에 모두 적용한다", async () => {
    const lines = ["무기계약직 채용", "모집분야: 시설", "고용형태: 정규직", "모집분야: 연구", "고용형태: 무기계약직"];
    const verdict = await judgeForms(lines, [form("제목", lines[0], "무기계약직"), form("고용형태", lines[2], "정규직"), form("고용형태", lines[4], "무기계약직")]);
    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.headline).toBe("무기계약직");
  });

  it("공통 제목과 모든 모집단위가 어긋나면 각 단위의 단계 질문에 앞서 ②를 낸다", async () => {
    const lines = ["정규직 채용", "모집분야: 시설", "고용형태: 무기계약직", "입사 시 인턴", "모집분야: 연구", "고용형태: 무기계약직", "입사 시 인턴"];
    const verdict = await judgeForms(lines, [form("제목", lines[0], "정규직"), form("고용형태", lines[2], "무기계약직"), form("본문", lines[3], "인턴")]);
    expect(verdict.code).toBe("CONFLICT");
  });

  it("한 모집단위는 무기계약직, 다른 모집단위는 인턴이면 '입사할 때의 형태'가 아니라 '모집단위마다 다르다'로 묻는다 (④)", async () => {
    const verdict = await judgeForms(
      ["2026년 직원 채용", "모집분야: 시설관리", "고용형태: 무기계약직", "모집분야: 사무보조", "고용형태: 체험형 인턴"],
      [form("고용형태", "고용형태: 무기계약직", "무기계약직"), form("고용형태", "고용형태: 체험형 인턴", "인턴")],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toBe(UNITS_REASON);
  });

  it("한 모집단위 안에 무기계약직과 인턴이 따로 적혀 있으면 그 두 줄로 입사할 때의 형태를 묻는다 (④)", async () => {
    const verdict = await judgeForms(
      ["2026년 직원 채용", "모집분야: 시설관리", "고용형태: 무기계약직", "비고: 인턴으로 3개월 근무", "모집분야: 사무보조", "고용형태: 무기계약직 (사무)"],
      [
        form("고용형태", "고용형태: 무기계약직", "무기계약직"),
        form("본문", "비고: 인턴으로 3개월 근무", "인턴"),
        form("고용형태", "고용형태: 무기계약직 (사무)", "무기계약직"),
      ],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.headline).toBe(STAGE_HEADLINE);
    expect(verdict.evidence.map((item) => item.text)).toEqual(["고용형태: 무기계약직", "비고: 인턴으로 3개월 근무"]);
  });

  it("제목은 '인턴'인데 모든 모집단위가 무기계약직이면 입사할 때의 형태를 묻는다 (④)", async () => {
    const title = "청년인턴 채용 공고";
    const verdict = await judgeForms(
      [title, "모집분야: 시설관리", "고용형태: 무기계약직 (시설)", "모집분야: 사무보조", "고용형태: 무기계약직 (사무)"],
      [
        form("제목", title, "인턴"),
        form("고용형태", "고용형태: 무기계약직 (시설)", "무기계약직"),
        form("고용형태", "고용형태: 무기계약직 (사무)", "무기계약직"),
      ],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.headline).toBe(STAGE_HEADLINE);
  });

  it("제목은 '인턴', 한 모집단위는 무기계약직, 다른 모집단위는 정규직이면 ②가 아니라 ④다 (#35 검토에서 찾음)", async () => {
    // 사무에 지원하면 '입사할 때의 형태를 모름'(④), 연구에 지원하면 불일치(②)다. 어느 모집단위에 지원해도 어긋나는 것이 아니다.
    const title = "청년인턴 채용 공고";
    const verdict = await judgeForms(
      [title, "모집분야: 사무", "고용형태: 무기계약직", "모집분야: 연구", "고용형태: 정규직"],
      [form("제목", title, "인턴"), form("고용형태", "고용형태: 무기계약직", "무기계약직"), form("고용형태", "고용형태: 정규직", "정규직")],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toBe(UNITS_REASON);
  });

  it("모집단위가 없으면 엔진의 판정 그대로다: 제목 '정규직' + 고용형태 '무기계약직'은 ①, 첫 줄은 '무기계약직'", async () => {
    const title = "정규직 직원 채용 공고";
    const verdict = await judgeForms([title, "고용형태: 무기계약직"], [form("제목", title, "정규직"), form("고용형태", "고용형태: 무기계약직", "무기계약직")]);

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.headline).toBe("무기계약직");
  });

  it("한 모집단위는 정규직, 다른 모집단위는 무기계약직이면 함께 적힌 형태가 없어 ④다 (자리마다 형태가 다르다)", async () => {
    const verdict = await judgeForms(
      ["2026년 직원 채용", "모집분야: 일반직", "고용형태: 정규직", "모집분야: 공무직", "고용형태: 무기계약직"],
      [form("고용형태", "고용형태: 정규직", "정규직"), form("고용형태", "고용형태: 무기계약직", "무기계약직")],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toBe(UNITS_REASON);
  });

  it("한 모집단위에만 '무기계약직'이 있으면, 두 모집단위에 '정규직'이 함께 적혀 있어도 공고 전체를 '무기계약직'이라고 하지 않는다 (④ · #35 네 번째 검토)", async () => {
    // 공무직 안의 '채용형태: 정규직' 줄 하나 때문에 '함께 적힌 형태(정규직)가 있다'가 되어, 엔진의 ①(첫 줄 무기계약직)이
    // 그대로 나왔다. 일반직에 지원하는 사람에게는 틀린 안내다.
    const verdict = await judgeForms(
      ["2026년 직원 채용", "모집분야: 일반직", "고용형태: 정규직", "모집분야: 공무직", "고용형태: 무기계약직", "채용형태: 정규직"],
      [
        form("고용형태", "고용형태: 정규직", "정규직"),
        form("고용형태", "고용형태: 무기계약직", "무기계약직"),
        form("고용형태", "채용형태: 정규직", "정규직"),
      ],
    );

    expect(verdict.code).toBe("NO_EVIDENCE");
    expect(verdict.reason).toBe(UNITS_REASON);
  });

  it("제목에 '무기계약직'이 적혀 있고 모든 모집단위가 '정규직'이면 엔진의 ①(첫 줄 무기계약직) 그대로다", async () => {
    const title = "무기계약직 직원 채용 공고";
    const verdict = await judgeForms(
      [title, "모집분야: 일반직", "고용형태: 정규직", "모집분야: 시설직", "고용형태: 정규직 (시설)"],
      [form("제목", title, "무기계약직"), form("고용형태", "고용형태: 정규직", "정규직"), form("고용형태", "고용형태: 정규직 (시설)", "정규직")],
    );

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.headline).toBe("무기계약직");
  });

  it("모든 모집단위에 '정규직'과 '무기계약직'이 함께 적혀 있으면 ①(첫 줄 무기계약직) 그대로다", async () => {
    const verdict = await judgeForms(
      [
        "2026년 직원 채용",
        "모집분야: 일반직",
        "고용형태: 정규직(무기계약직) 일반",
        "모집분야: 시설직",
        "고용형태: 정규직(무기계약직) 시설",
      ],
      [
        form("고용형태", "고용형태: 정규직(무기계약직) 일반", "정규직"),
        form("고용형태", "고용형태: 정규직(무기계약직) 일반", "무기계약직"),
        form("고용형태", "고용형태: 정규직(무기계약직) 시설", "정규직"),
        form("고용형태", "고용형태: 정규직(무기계약직) 시설", "무기계약직"),
      ],
    );

    expect(verdict.code).not.toBe("CONFLICT");
  });
});

describe("공고 판정 — 보수: 상여금이 들어 있다고 적힌 금액 (11-22 두 사람이 정함)", () => {
  const pay = (where: string, text: string, unit: string, amount: number, weeklyHours = 0) => ({ source: "posting", where, text, unit, amount, weeklyHours });
  const HOURS = "근무시간: 주 40시간";
  const judgePayOf = async (line: string, unit: string, amount: number) =>
    (
      await judgePosting(
        { posting: ["사무직 채용", line, HOURS].join("\n"), condition: "pay", asOf: AS_OF },
        { ask: fakeAsk([pay("급여", line, unit, amount), pay("근무시간", HOURS, "", 0, 40)]) },
      )
    ).verdict;

  it.each([false, true])("기본급과 별도의 매월 상여금이 있으면 합산 급여를 묻는다 (부분 인용 %s)", async (partial) => {
    const base = "월  기본급\t200만 원";
    const line = base + ", 매월 상여금 30만 원";
    const verdict = (await judgePosting(
      { posting: [line, HOURS].join("\n"), condition: "pay", asOf: AS_OF },
      { ask: fakeAsk([pay("급여", partial ? base : line, "월급", 2_000_000), pay("근무시간", HOURS, "", 0, 40)]) },
    )).verdict;
    expect(verdict.code).toBe("NOT_COMPARABLE");
    expect(verdict.questions.join(" ")).toContain("상여금");
    expect(verdict.evidence.map((e) => e.text)).toContain(line);
  });

  it("부분 인용한 월급 뒤 괄호의 상여금 포함 연봉은 월급에 적용하지 않는다", async () => {
    const line = "급여: 월 250만원 (상여금 포함 연봉 3,400만원)";
    const actual = async (quote: string, unit: string, amount: number) =>
      (await judgePosting({ posting: [line, HOURS].join("\n"), condition: "pay", asOf: AS_OF },
        { ask: fakeAsk([pay("급여", quote, unit, amount), pay("근무시간", HOURS, "", 0, 40)]) })).verdict;
    expect((await actual("월 250만원", "월급", 2_500_000)).code).toBe("CONFIRMED");
    expect((await actual("연봉 3,400만원", "연봉", 34_000_000)).code).toBe("NOT_COMPARABLE");
  });

  it.each([
    ["연봉  3,000만원(상여금 포함)", "NOT_COMPARABLE"],
    ["연봉  3,000만원(매월 상여금 포함)", "CONFIRMED"],
    ["연봉  3,000만원(매월 상여금 포함, 명절 상여금 포함)", "NOT_COMPARABLE"],
  ])("금액만 옮겨도 같은 급여 원문에서 포함된 상여금과 근거를 확인한다 (%s)", async (line, code) => {
    const verdict = (await judgePosting({ posting: [line, HOURS].join("\n"), condition: "pay", asOf: AS_OF },
      { ask: fakeAsk([pay("급여", "연봉  3,000만원", "연봉", 30_000_000), pay("근무시간", HOURS, "", 0, 40)]) })).verdict;
    expect(verdict.code).toBe(code);
    expect(verdict.evidence.map((item) => item.text)).toContain(line);
  });

  it.each([
    ["연봉 3,000만원(상여금 포함), 연봉 3,000만원(매월 상여금 포함)", "CONFIRMED"],
    ["연봉 3,000만원(매월 상여금 포함), 연봉 3,000만원(명절 상여금 포함)", "NOT_COMPARABLE"],
  ])("한 인용문에 반복된 같은 금액의 상여 방식을 함께 읽는다 (%s)", async (line, code) => {
    expect((await judgePayOf(line, "연봉", 30_000_000)).code).toBe(code);
  });

  it("'연봉 3,000만 원(상여금 포함)'은 코드가 문장에서 '상여금 포함'을 읽어 ③으로 둔다", async () => {
    const verdict = await judgePayOf("급여: 연봉 3,000만 원(상여금 포함)", "연봉", 30_000_000);

    expect(verdict.code).toBe("NOT_COMPARABLE");
    expect(verdict.reason).toContain("이 금액에는 상여금이 포함돼 있습니다. 상여금 액수와 지급 주기가 적혀 있지 않아");
    expect(verdict.reason).not.toContain("상여금이나 수당이 들어 있는지는 공고만으로 알 수 없습니다");
  });

  it("괄호 없이 적은 '연봉 3,000만원 상여금 포함'도 '액수와 지급 주기가 적혀 있지 않아'라고 적는다 (#35 검토)", async () => {
    const verdict = await judgePayOf("급여: 연봉 3,000만원 상여금 포함", "연봉", 30_000_000);

    expect(verdict.code).toBe("NOT_COMPARABLE");
    expect(verdict.reason).toContain("상여금 액수와 지급 주기가 적혀 있지 않아");
  });

  it("'연봉 3,000만 원(상여금이 포함되지 않습니다)'은 상여금이 들어 있다는 말이 아니다 (전과 같이 ① · Codex)", async () => {
    expect((await judgePayOf("급여: 연봉 3,000만 원(상여금이 포함되지 않습니다)", "연봉", 30_000_000)).code).toBe("CONFIRMED");
  });

  it("'연봉 3,000만원 (상여금 포함 시 3,500만원)'의 3,000만원은 상여금이 들어 있는 금액이 아니다 (전과 같이 ① · #35 네 번째 검토)", async () => {
    const verdict = await judgePayOf("급여: 연봉 3,000만원 (상여금 포함 시 3,500만원)", "연봉", 30_000_000);

    expect(verdict.code).toBe("CONFIRMED");
    expect(verdict.reason).not.toContain("이 금액에는 상여금이 포함돼 있습니다");
  });

  it("'연봉 3,200만 원(퇴직금 포함)'은 읽지 않는다. 정한 것은 상여금까지다 (전과 같이 ①)", async () => {
    expect((await judgePayOf("급여: 연봉 3,200만 원(퇴직금 포함)", "연봉", 32_000_000)).code).toBe("CONFIRMED");
  });

  it("'연봉 3,000만 원(매월 지급하는 상여금 포함)'은 최저임금 비교에 넣는 상여금이라 전과 같이 ①이다", async () => {
    expect((await judgePayOf("급여: 연봉 3,000만 원(매월 지급하는 상여금 포함)", "연봉", 30_000_000)).code).toBe("CONFIRMED");
  });

  it("'연봉 3,000만 원(상여금 별도)'은 전과 같이 ①이다", async () => {
    expect((await judgePayOf("급여: 연봉 3,000만 원(상여금 별도)", "연봉", 30_000_000)).code).toBe("CONFIRMED");
  });

  it("'연봉 2,400만 원(상여금 포함)'은 전과 같이 ②다", async () => {
    expect((await judgePayOf("급여: 연봉 2,400만 원(상여금 포함)", "연봉", 24_000_000)).code).toBe("CONFLICT");
  });
});
