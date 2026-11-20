import { describe, expect, it } from "vitest";
import type { Company } from "@/types";
import { findCompanies } from "./find";

// 여기 나오는 회사 이름·별칭·닮은 회사는 모두 지어낸 것이다. 실제 회사가 아니다.

function company(
  id: string,
  name: string,
  aliases: string[] = [],
  lookalikes: string[] = [],
): Company {
  return {
    id,
    name,
    aliases,
    lookalikes: lookalikes.map((item) => ({ name: item, howToTell: "주소가 다름" })),
    type: "비상장",
    fair: { booth: true, interview: false, online: false },
    facts: [],
  };
}

const ids = (text: string, companies: Company[]) => findCompanies(text, companies).map((m) => m.company.id);

describe("회사 찾기 — 이름과 별칭", () => {
  it("공고에 회사 이름이 있으면 그 회사를 찾고, 맞은 이름을 알려 준다", () => {
    const yesi = company("yesi", "예시주식회사");

    expect(findCompanies("예시주식회사 회계팀 신입 채용", [yesi])).toEqual([
      { company: yesi, matchedName: "예시주식회사" },
    ]);
  });

  it("별칭으로도 찾는다", () => {
    const yesi = company("yesi", "예시주식회사", ["예시전자"]);

    expect(findCompanies("[예시전자] 생산관리 채용", [yesi])).toEqual([
      { company: yesi, matchedName: "예시전자" },
    ]);
  });

  it("㈜와 (주)는 같은 글자로 본다", () => {
    const yesi = company("yesi", "가나다라", ["㈜가나다"]);

    expect(findCompanies("(주)가나다 신입 채용", [yesi])[0]?.matchedName).toBe("㈜가나다");
  });

  it("영어 이름은 대소문자와 전각 글자를 가리지 않는다", () => {
    const qrst = company("qrst", "큐알에스티", ["QRST"]);

    expect(ids("qrst 판교 R&D 센터", [qrst])).toEqual(["qrst"]);
    expect(ids("ＱＲＳＴ 판교", [qrst])).toEqual(["qrst"]);
  });

  it("긴 이름을 먼저 보고, 맞은 이름은 회사 파일에 적힌 그대로 돌려준다", () => {
    const yesi = company("yesi", "예시", ["예시주식회사"]);

    expect(findCompanies("예시주식회사 채용", [yesi])[0]?.matchedName).toBe("예시주식회사");
  });

  it("두 글자보다 짧은 이름은 찾지 않는다", () => {
    const one = company("one", "가", [" 나 ", "Z"]);

    expect(findCompanies("가나 Z 회사", [one])).toEqual([]);
  });

  it("회사 이름이 없으면 아무 회사도 찾지 않는다", () => {
    expect(findCompanies("회계 담당자 신입 채용", [company("yesi", "예시주식회사")])).toEqual([]);
  });

  it("회사 목록이 비어 있으면 빈 목록이다", () => {
    expect(findCompanies("예시주식회사 채용", [])).toEqual([]);
  });

  it("한 공고에 여러 회사 이름이 있으면 회사 목록 순서대로 하나씩 돌려준다", () => {
    const a = company("a", "가나전자");
    const b = company("b", "다라화학");
    const c = company("c", "마바식품");

    expect(ids("다라화학 협력사 가나전자에서 채용합니다. 가나전자 판교", [a, b, c])).toEqual(["a", "b"]);
  });
});

describe("회사 찾기 — 영어 이름은 낱말 경계에서만", () => {
  const pha = company("pha", "피에이치에이", ["PHA"]);

  it("앞뒤가 영어 글자·숫자가 아니면 찾는다", () => {
    expect(ids("PHA 수원연구소 채용", [pha])).toEqual(["pha"]);
    expect(ids("(PHA) 연구원", [pha])).toEqual(["pha"]);
    expect(ids("㈜PHA는 수원에 있습니다", [pha])).toEqual(["pha"]);
  });

  it.each(["ALPHA 센터", "PHASE 2 프로젝트", "ALPHA1 팀", "PHA2 라인"])(
    "'%s'처럼 다른 영어 낱말 안에 있으면 찾지 않는다",
    (text) => {
      expect(ids(text, [pha])).toEqual([]);
    },
  );

  it("낱말 안에 있는 것을 건너뛰고 뒤에 따로 적힌 이름을 찾는다", () => {
    expect(ids("ALPHA 센터와 PHA 연구소", [pha])).toEqual(["pha"]);
  });

  it("점·&·괄호가 든 영어 이름도 영어 이름으로 본다", () => {
    const co = company("co", "예시씨오", ["EXAMPLE CO."]);

    expect(ids("EXAMPLE CO. 채용", [co])).toEqual(["co"]);
    expect(ids("MYEXAMPLE CO. 채용", [co])).toEqual([]);
  });
});

describe("회사 찾기 — 짧은 한글 이름", () => {
  const padu = company("padu", "파두");

  it.each([
    ["(주)파두 채용", "괄호 뒤"],
    ["파두는 반도체 회사입니다", "조사 앞"],
    ["회사 소개\n파두 판교", "줄 맨 앞"],
    ["파두", "글 전체"],
    ["[파두] 신입", "대괄호 안"],
  ])("'%s'에서는 찾는다 (%s)", (text) => {
    expect(ids(text, [padu])).toEqual(["padu"]);
  });

  it("바로 앞이 한글이면 다른 낱말의 일부로 보고 찾지 않는다", () => {
    expect(ids("초음파두께 측정 장비 운영", [padu])).toEqual([]);
  });

  it("띄어 쓴 글을 붙여 읽지 않는다", () => {
    expect(ids("초음파 두께 측정", [padu])).toEqual([]);
  });

  it("네 글자 이상인 한글 이름은 앞이 한글이어도 찾는다", () => {
    expect(ids("우리예시주식회사", [company("yesi", "예시주식회사")])).toEqual(["yesi"]);
  });
});

describe("회사 찾기 — 이름이 닮은 회사", () => {
  // 지어낸 쌍: 회사 이름 / 닮은 회사 이름
  it("'예시텍'만 적힌 공고는 '예시'로 찾지 않는다", () => {
    const yesi = company("yesi", "예시", [], ["예시텍"]);

    expect(ids("예시텍 생산직 채용", [yesi])).toEqual([]);
  });

  it("닮은 회사와 따로 이 회사 이름도 적혀 있으면 찾는다", () => {
    const yesi = company("yesi", "예시", [], ["예시텍"]);

    expect(ids("예시텍과 예시가 함께 채용합니다", [yesi])).toEqual(["yesi"]);
  });

  it("'가나바이오로직스'만 적힌 공고는 '가나바이오'로 찾지 않는다", () => {
    const gana = company("gana", "가나바이오", [], ["가나바이오로직스"]);

    expect(ids("가나바이오로직스 연구원 모집", [gana])).toEqual([]);
  });

  it("영어 닮은 회사 이름도 대소문자를 가리지 않고 지운다", () => {
    const qrs = company("qrs", "큐알에스", ["QRS"], ["QRS Systems"]);

    expect(ids("qrs systems 판교", [qrs])).toEqual([]);
    expect(ids("QRS 수원", [qrs])).toEqual(["qrs"]);
  });

  it("닮은 회사 이름이 이 회사 이름 안에 들어 있으면, 이 회사 이름을 지우지 않는다", () => {
    const tech = company("tech", "예시텍", [], ["예시"]);

    expect(ids("예시텍 생산직 채용", [tech])).toEqual(["tech"]);
    expect(ids("예시 생산직 채용", [tech])).toEqual([]);
  });

  it("한 회사의 닮은 회사 목록은 다른 회사를 찾는 데 영향을 주지 않는다", () => {
    const yesi = company("yesi", "예시", [], ["예시텍"]);
    const tech = company("tech", "예시텍");

    expect(ids("예시텍 생산직 채용", [yesi, tech])).toEqual(["tech"]);
  });
});

describe("회사 찾기 — 이름의 앞뒤 경계 (검토에서 찾음)", () => {
  it("'+' 같은 문장부호가 든 영어 이름도 낱말 경계에서만 찾는다", () => {
    const abc = company("abc", "AB+C");

    expect(ids("AB+C 채용", [abc])).toEqual(["abc"]);
    expect(ids("XAB+C 채용", [abc])).toEqual([]);
    expect(ids("AB+C2 팀 채용", [abc])).toEqual([]);
  });

  it("영어 글자로 시작하는 한글 섞인 이름은 앞이 영어 글자면 찾지 않는다", () => {
    const qr = company("qr", "QR전자");

    expect(ids("QR전자 생산직 채용", [qr])).toEqual(["qr"]);
    expect(ids("XQR전자 생산직 채용", [qr])).toEqual([]);
  });

  it("영어 글자로 끝나는 한글 섞인 이름은 뒤가 영어 글자면 찾지 않는다", () => {
    const ganaAb = company("gana-ab", "가나다라AB");

    expect(ids("가나다라AB 채용", [ganaAb])).toEqual(["gana-ab"]);
    expect(ids("가나다라ABC 채용", [ganaAb])).toEqual([]);
  });

  it("닮은 회사 이름을 지운 자리 바로 뒤의 짧은 이름은 찾지 않는다 (원문에서는 바로 앞이 한글이다)", () => {
    const dara = company("dara", "다라", [], ["가나"]);

    expect(ids("가나다라마바 채용", [dara])).toEqual([]);
    expect(ids("가나와는 다른 회사입니다. 다라 채용", [dara])).toEqual(["dara"]);
  });
});
