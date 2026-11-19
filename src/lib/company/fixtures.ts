/**
 * 테스트용 자료. 실제 회사 사실이 아니다.
 * 기준 문서(docs/PROJECT_BRIEF.md) 7장에 실린 예시 회사 파일 그대로다.
 */
export function exampleCompany() {
  return {
    id: "example-co",
    name: "예시주식회사",
    aliases: ["㈜예시", "EXAMPLE CO."],
    lookalikes: [
      { name: "예시텍", howToTell: "주소(○○시)와 업종(○○)이 다름" },
    ],
    type: "상장",
    fair: { booth: true, interview: false, online: true },
    facts: [
      {
        key: "hq_address",
        value: "○○도 ○○시 ○○로 1",
        level: "official",
        sourceName: "사업보고서",
        sourceUrl: "https://...",
        asOf: "2026-09-30",
        checkedBy: "예소",
        checkedOn: "2026-11-20",
      },
    ],
  };
}
