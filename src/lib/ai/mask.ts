/**
 * 연락처 가리기 (기준 문서 5장 1단계, 9장 2항).
 * 공고 글을 AI에 보내기 전에 전화번호·이메일·담당자 이름을 가린다.
 *
 * 판정 규칙은 날짜·금액·경력 연수·주소 번지를 읽으므로, 그런 숫자는 건드리지 않게
 * 일부러 좁게 잡았다. 놓치는 형식이 있으면 넓히기보다 테스트를 먼저 더한다.
 */

export interface MaskCounts {
  phone: number;
  email: number;
  name: number;
}

export interface MaskResult {
  text: string;
  counts: MaskCounts;
}

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;

/**
 * 숫자나 '숫자+구분자' 바로 뒤에서는 시작하지 않는다 (날짜·번호 중간을 자르지 않게).
 * 구분자는 같은 줄의 글자만 본다. 줄바꿈까지 보면 '채용인원 1⏎010-…'의 번호를 놓친다.
 */
const NOT_AFTER_NUMBER = String.raw`(?<!\d[.\- \t]?)`;
/** 번호 안의 구분자. 줄을 넘지 않는다. */
const SEP = String.raw`[ \t.\-]?`;
/** 휴대전화·지역번호·070·안심번호(050x) 앞자리 */
const PREFIX = String.raw`0(?:1[016789]|2|[3-6][1-5]|70|50\d)`;

const PHONE_PATTERNS: RegExp[] = [
  // +82 국가번호: +82-10-0000-0000, +82 2 000 0000, +82-(0)10-...
  new RegExp(
    String.raw`\+82${SEP}(?:\(0\)\s?)?(?:1[016789]|2|[3-6][1-5]|70)${SEP}\d{3,4}${SEP}\d{4}(?!\d)`,
    "g",
  ),
  // 휴대전화·지역번호·070·안심번호(050x). 지역번호는 괄호로 감싸거나(02) 000-0000,
  // 닫는 괄호만 붙일 수 있다: 02)000-0000, 031) 000-0000
  new RegExp(
    String.raw`${NOT_AFTER_NUMBER}(?:\(${PREFIX}\)|${PREFIX}\)?)${SEP}\d{3,4}${SEP}\d{4}(?!\d)`,
    "g",
  ),
  // 15xx·16xx·18xx 대표번호. 붙여 쓴 8자리(18000000)는 금액일 수 있어 구분자가 있을 때만,
  // '1800-2400만원'처럼 뒤에 단위가 오거나 '1800-2400,000원'처럼 쉼표 뒤에 숫자 세 자리가
  // 딱 오면 금액으로 보고 뺀다. '1588-0000, 이메일'의 목록 쉼표와
  // '1588-0000,1577-0000'처럼 이어 붙인 번호는 번호로 본다.
  new RegExp(
    String.raw`${NOT_AFTER_NUMBER}1[568]\d{2}[ \t.\-]\d{4}(?!\d|,\d{3}(?!\d)|\s*[만천억원])`,
    "g",
  ),
];

/**
 * 담당자 이름 앞에 오는 말. 긴 것부터 적는다.
 * '담당자' 뒤에 '명'·'성명'·'이름'이 붙은 이름 칸(담당자명:, 담당자 성명:)은 콜론이 올 때만 라벨로 본다.
 * '담당'(앞에 채용·인사가 붙을 수 있다)은 바로 뒤에 콜론이 올 때만 라벨로 본다.
 * 그래서 '담당 지역: 경기 남부', '담당업무: 마케팅'은 건드리지 않는다.
 */
const LABEL = String.raw`(?:(?:채용\s?|인사\s?)?담당자(?:\s?(?:성명|이름|명)(?=[ \t]*[:：]))?|(?:채용\s?|인사\s?)?담당(?=[ \t]*[:：])|문의처|문의)`;
/** 이름 뒤에 붙는 직함 */
const TITLE = "(?:대리|과장|차장|부장|팀장|실장|매니저|주임|사원|선임|책임|수석|프로|님)";
/** 라벨 뒤 부서 이름. 예: "인사팀 " */
const DEPT = String.raw`(?:[가-힣]{1,10}(?:팀|본부|센터|부서)\s+)?`;
/**
 * 라벨 + (콜론 또는 띄어쓰기) + 부서? + 이름(2~4글자).
 * 이름 뒤에는 직함, 줄 끝, 문장부호(마침표 포함), 괄호·[가린 값]만 올 수 있다.
 * 그래서 '문의 사항은 메일로'의 '사항은'은 이름으로 보지 않는다.
 */
const NAME = new RegExp(
  String.raw`(${LABEL}(?:[ \t]*[:：][ \t]*|[ \t]+)${DEPT})([가-힣]{2,4}?)(?=[ \t]*${TITLE}|[ \t]*(?:[,，/()·|;.]|$)|[ \t]+[\[(])`,
  "gm",
);

/** 라벨 뒤에 와도 이름이 아닌 낱말 */
const NOT_NAMES = new Set([
  "우대",
  "채용",
  "모집",
  "경력",
  "신입",
  "사항",
  "업무",
  "없음",
  "미정",
  "별도",
  "참고",
  "확인",
  "메일",
  "전화",
  "이메일",
  "아래",
  "하단",
  "공고",
]);

function isNotName(word: string): boolean {
  return NOT_NAMES.has(word) || /(?:팀|본부|센터|부서)$/.test(word);
}

export function maskContacts(text: string): MaskResult {
  const counts: MaskCounts = { phone: 0, email: 0, name: 0 };

  let out = text.replace(EMAIL, () => {
    counts.email += 1;
    return "[이메일]";
  });

  for (const pattern of PHONE_PATTERNS) {
    out = out.replace(pattern, () => {
      counts.phone += 1;
      return "[전화번호]";
    });
  }

  out = out.replace(NAME, (whole: string, label: string, name: string) => {
    if (isNotName(name)) return whole;
    counts.name += 1;
    return `${label}[이름]`;
  });

  return { text: out, counts };
}
