import { describe, expect, it } from "vitest";
import { maskContacts } from "./mask";

// 테스트의 전화번호·이메일·이름은 모두 지어낸 것이다.

describe("연락처 가리기 — 전화번호", () => {
  it.each([
    ["휴대전화 하이픈", "연락처 010-0000-0000"],
    ["휴대전화 점", "연락처 010.0000.0000"],
    ["휴대전화 띄어쓰기", "연락처 010 0000 0000"],
    ["휴대전화 붙여 쓰기", "연락처 01000000000"],
    ["서울 지역번호", "전화 02-000-0000"],
    ["지역번호 괄호", "전화 (031) 000-0000"],
    ["지역번호 괄호 붙여 쓰기", "전화 (02)000-0000"],
    ["인터넷 전화 070", "전화 070-0000-0000"],
    ["안심번호 0507", "연락처 0507-0000-0000"],
    ["안심번호 0504 띄어쓰기", "연락처 0504 000 0000"],
    ["안심번호 0502 붙여 쓰기", "연락처 050200000000"],
    ["대표번호 15xx", "대표번호 1588-0000"],
    ["대표번호 16xx 띄어쓰기", "대표번호 1600 0000"],
    ["대표번호 1800", "대표번호 1800-0000"],
    ["대표번호 1811 점", "대표번호 1811.0000"],
    ["대표번호 1833", "대표번호 1833-0000"],
    ["대표번호 1855", "대표번호 1855-0000"],
    ["대표번호 1877 띄어쓰기", "대표번호 1877 0000"],
    ["대표번호 1899", "대표번호 1899-0000"],
    ["국가번호 +82 휴대전화", "Tel +82-10-0000-0000"],
    ["국가번호 +82 띄어쓰기", "Tel +82 10 0000 0000"],
    ["국가번호 +82 서울", "Tel +82-2-000-0000"],
  ])("%s 형식의 번호를 [전화번호]로 바꾼다", (_name, text) => {
    const result = maskContacts(text);

    expect(result.text).toMatch(/\[전화번호\]$/);
    expect(result.text).not.toMatch(/\d{3,}/);
    expect(result.counts.phone).toBe(1);
  });

  it("'Tel.' 바로 뒤에 붙은 번호도 가린다", () => {
    expect(maskContacts("Tel.010-0000-0000").text).toBe("Tel.[전화번호]");
  });

  it("번호가 여러 개면 모두 가리고 개수를 센다", () => {
    const result = maskContacts("010-0000-0000 / 02-000-0000");

    expect(result.text).toBe("[전화번호] / [전화번호]");
    expect(result.counts.phone).toBe(2);
  });
});

describe("연락처 가리기 — 이메일", () => {
  it("이메일 주소를 [이메일]로 바꾼다", () => {
    const result = maskContacts("지원서는 recruit.team@example.com 으로 보내 주세요.");

    expect(result.text).toBe("지원서는 [이메일] 으로 보내 주세요.");
    expect(result.counts.email).toBe(1);
  });

  it("하위 도메인과 + 기호가 있는 주소도 가린다", () => {
    expect(maskContacts("hr+2027@mail.example.com").text).toBe("[이메일]");
  });
});

describe("연락처 가리기 — 담당자 이름", () => {
  it.each([
    ["담당자: 홍길동", "담당자: [이름]"],
    ["담당자 홍길동", "담당자 [이름]"],
    ["채용담당자 김철수 대리", "채용담당자 [이름] 대리"],
    ["채용 담당자: 김철수", "채용 담당자: [이름]"],
    ["인사담당자 : 이영수 과장", "인사담당자 : [이름] 과장"],
    ["문의: 인사팀 박영희 매니저", "문의: 인사팀 [이름] 매니저"],
    ["문의처: 홍길동님", "문의처: [이름]님"],
    ["담당자 홍길동 (010-0000-0000)", "담당자 [이름] ([전화번호])"],
    ["담당자: 홍길동, hong@example.com", "담당자: [이름], [이메일]"],
  ])("'%s'의 이름을 가린다", (text, expected) => {
    const result = maskContacts(text);

    expect(result.text).toBe(expected);
    expect(result.counts.name).toBe(1);
  });

  it("줄이 바뀌어도 줄 끝의 담당자 이름을 가린다", () => {
    const result = maskContacts("담당자: 홍길동\n근무지: 경기 성남시");

    expect(result.text).toBe("담당자: [이름]\n근무지: 경기 성남시");
  });

  it.each([
    "담당업무: 회계 결산",
    "담당 지역: 경기 남부",
    "문의 사항은 메일로 보내 주세요.",
    "[판교] 회계 담당자(신입)",
    "회계 담당자 채용",
    "채용 담당자 우대",
    "문의하기 버튼을 누르세요",
    "문의: 인사팀",
  ])("보통 낱말 '%s'은 바꾸지 않는다", (text) => {
    const result = maskContacts(text);

    expect(result.text).toBe(text);
    expect(result.counts.name).toBe(0);
  });
});

describe("연락처 가리기 — 판정에 쓰는 숫자는 그대로 둔다", () => {
  it.each([
    "접수 마감: 2026-11-20",
    "접수 마감: 2026.11.20",
    "근무 기간: 2026-12-01 ~ 2027-05-31",
    "연봉 3,000만원",
    "연봉 1600-2000만원",
    "연봉 1800-2400만원",
    "연봉 1800 ~ 2400만 원",
    "연봉 1800-2400 만원",
    "월 1,800,000원",
    "연봉 18000000원",
    "18000000",
    "월 2,156,880원",
    "연봉 30000000원",
    "경력 3년 이상",
    "경기 성남시 분당구 판교로 123",
    "우편번호 13487",
    "근무시간 09:00-18:00",
    "사업자등록번호 000-00-00000",
  ])("'%s'은 바꾸지 않는다", (text) => {
    const result = maskContacts(text);

    expect(result.text).toBe(text);
    expect(result.counts).toEqual({ phone: 0, email: 0, name: 0 });
  });
});

describe("연락처 가리기 — 검토에서 찾은 빈틈", () => {
  it.each([
    ["담당: 홍길동", "담당: [이름]"],
    ["담당 : 인사팀 홍길동 과장", "담당 : 인사팀 [이름] 과장"],
    ["채용담당: 홍길동", "채용담당: [이름]"],
    ["인사 담당: 홍길동", "인사 담당: [이름]"],
  ])("'자' 없는 라벨 '%s'도 콜론이 있으면 이름을 가린다", (text, expected) => {
    const result = maskContacts(text);

    expect(result.text).toBe(expected);
    expect(result.counts.name).toBe(1);
  });

  it.each(["담당 지역: 경기 남부", "담당업무: 마케팅", "담당 홍길동", "담당 업무는 회계입니다."])(
    "콜론이 바로 붙지 않은 '담당' 문장 '%s'은 바꾸지 않는다",
    (text) => {
      expect(maskContacts(text).text).toBe(text);
    },
  );

  it("앞줄이 숫자로 끝나도 다음 줄의 번호를 가린다", () => {
    const result = maskContacts("채용인원 1\n010-0000-0000");

    expect(result.text).toBe("채용인원 1\n[전화번호]");
    expect(result.counts.phone).toBe(1);
  });

  it("앞줄이 날짜로 끝나도 다음 줄의 대표번호를 가린다", () => {
    expect(maskContacts("마감 2026-11-20\n1588-0000").text).toBe("마감 2026-11-20\n[전화번호]");
  });

  it.each([
    ["전화: 02)000-0000", "전화: [전화번호]"],
    ["전화: 031) 000-0000", "전화: [전화번호]"],
    ["031)000-0000", "[전화번호]"],
  ])("여는 괄호 없이 지역번호 뒤에 닫는 괄호만 있는 '%s'도 가린다", (text, expected) => {
    expect(maskContacts(text).text).toBe(expected);
  });

  it("이름 뒤에 마침표가 와도 가린다", () => {
    const result = maskContacts("담당자: 홍길동.");

    expect(result.text).toBe("담당자: [이름].");
    expect(result.counts.name).toBe(1);
  });

  it.each([
    "근무 기간: 2026-12-01 ~ 2027-05-31",
    "모집 2명\n2026.11.20 마감",
    "경력 3년 이상\n연봉 3,000만원",
    "1) 회계 결산 2) 세무 신고",
  ])("줄이 바뀌거나 괄호가 있어도 '%s'의 숫자는 그대로 둔다", (text) => {
    const result = maskContacts(text);

    expect(result.text).toBe(text);
    expect(result.counts.phone).toBe(0);
  });
});

describe("연락처 가리기 — 대표번호 뒤 쉼표", () => {
  it("대표번호 뒤에 목록 쉼표가 오면 번호를 가린다", () => {
    const result = maskContacts("연락처: 1588-0000, 이메일: hr@example.com");

    expect(result.text).toBe("연락처: [전화번호], 이메일: [이메일]");
    expect(result.counts.phone).toBe(1);
  });

  it("쉼표 뒤에 띄어쓰기 없이 글이 와도 가린다", () => {
    expect(maskContacts("1600-0000,문의").text).toBe("[전화번호],문의");
  });

  it.each(["연봉 1800-2400,000원", "1600 2000,000원"])(
    "쉼표 바로 뒤에 숫자가 오는 '%s'은 금액으로 보고 그대로 둔다",
    (text) => {
      expect(maskContacts(text).text).toBe(text);
    },
  );
});

describe("연락처 가리기 — 이름 칸 라벨과 이어 붙인 대표번호", () => {
  it.each([
    ["담당자명: 김가람", "담당자명: [이름]"],
    ["담당자 성명: 김가람", "담당자 성명: [이름]"],
    ["담당자성명: 김가람", "담당자성명: [이름]"],
    ["채용담당자 이름: 김가람", "채용담당자 이름: [이름]"],
    ["인사담당자명 : 김가람 대리", "인사담당자명 : [이름] 대리"],
  ])("'%s'처럼 담당자 뒤에 명·성명·이름이 붙어도 이름을 가린다", (text, expected) => {
    const result = maskContacts(text);

    expect(result.text).toBe(expected);
    expect(result.counts.name).toBe(1);
  });

  it("쉼표로 이어 붙인 대표번호 두 개를 모두 가린다", () => {
    const result = maskContacts("대표번호: 1588-0000,1577-0000");

    expect(result.text).toBe("대표번호: [전화번호],[전화번호]");
    expect(result.counts.phone).toBe(2);
  });
});
