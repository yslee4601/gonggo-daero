# 공고대로 소개서 별첨

2026 대한민국 청년 CAREER FAIR AI 해커톤 참가팀 대조군

2026년 11월 22일 검토본

## 팀 구성 및 역할

| 이름 | 역할 | 담당 업무 |
|---|---|---|
| 이예소 | 대표자, 판정 기준과 서버 개발 | 신입이 지원할 수 있는지, 공고에 적힌 근무지가 회사 자료와 일치하는지 판단하는 기준을 정했습니다. 서버가 연락처를 가린 뒤 AI에 공고를 보내고, AI가 인용한 문장이 원문에 있는지 검사하도록 구현했습니다. 최저임금 고시를 확인하고 서비스 배포와 AI 호출 설정을 맡았습니다. |
| 강현준 | 팀원, 화면 개발과 테스트 | 지원자가 공고를 입력하고 회사를 선택하면 판정 근거와 기준일을 보고 회사 이력서를 한 장으로 인쇄할 수 있도록 화면을 만들었습니다. 실제 공고 3건을 예시로 연결하고, 버튼을 여러 번 눌러도 같은 요청이 중복되지 않도록 했습니다. 코드 변경 때마다 테스트, 비밀값 검사와 라이선스 검사가 실행되도록 설정했습니다. |

두 사람은 회사의 본사 주소와 공고에 적힌 실제 근무지를 구분해 판정하기로 했습니다. 서비스에 등록한 주소 7건은 두 사람이 각각 원문을 확인했습니다. [판정 기준 합의 기록](https://github.com/yslee4601/gonggo-daero/pull/4), [회사별 주소 확인표](D1_COMPANY_REVIEW.md)

## 사전 개발 내역과 대회 기간 중 개발 범위

| 구분 | 내용 |
|---|---|
| 해커톤 이전 개발 범위 | 강현준은 대회 전에 만든 코드, 디자인, 자료를 이번 프로젝트에 재사용하지 않았습니다(11월 22일 본인 확인). 이예소의 재사용 여부는 아직 확인되지 않았습니다. |
| 해커톤 기간 중 개발 범위 | 11월 19일 주제와 판정 기준을 정리했습니다. 20일과 21일에는 신입 지원 여부와 근무지 판정을 실제 공고에 연결했습니다. 회사 선택부터 판정 근거와 부스에서 물어볼 질문을 한 장에 인쇄하는 기능까지 구현하고 자동 검사를 추가했습니다. |
| 타 공모전 출품 및 수상 여부 | 공고대로를 다른 공모전에 출품하거나 이 프로젝트로 수상한 이력은 없습니다(11월 22일 강현준 확인). |

개발 범위는 [첫 기획 문서](https://github.com/yslee4601/gonggo-daero/commit/b180e76)와 [11월 22일 기준 코드](https://github.com/yslee4601/gonggo-daero/tree/0f97bdb67bfa765718a9ecff73d10b21c10ff6d8)에 따라 작성했습니다. [개발 및 검증 기록](AI_USAGE_LOG.md)

## 외부 자원과 출처

### 채용공고와 판정에 사용한 자료

| 구분 | 명칭 | 출처와 이용 조건 | 사용 위치 |
|---|---|---|---|
| 외부 데이터 | 박람회 참가기업 명단 | 2026년 11월 20일 [대한상공회의소 채용상담관](https://korcham-careerfair.com/offline)에 게시된 기업별 카드를 확인했습니다. | 조사 대상 기업을 선정하고 현장 상담, 면접, 온라인 참여 여부를 기록했습니다. |
| 외부 데이터 | 회사 본사와 사업장 주소 | [파두](https://kind.krx.co.kr/external/2026/03/18/001358/20260318006296/11011.htm), [파인엠텍](https://kind.krx.co.kr/external/2026/03/18/001619/20260318007495/11011.htm), [피에이치에이](https://kind.krx.co.kr/external/2026/03/18/000288/20260318001559/11011.htm)의 2025년 12월 31일 기준 사업보고서. [한국남부발전](https://www.alio.go.kr/organ/organDisclosureDtl.do?apbaId=C0043), [한전원자력연료](https://www.alio.go.kr/organ/organDisclosureDtl.do?apbaId=C0236), [한국로봇산업진흥원](https://www.alio.go.kr/organ/organDisclosureDtl.do?apbaId=C0450)의 ALIO 공시와 [파인엠텍 홈페이지](https://www.finemtec.com/)는 2026년 11월 20일 확인했습니다. | 본사 주소 6건과 파인엠텍 화성 사업장 주소 1건을 공고의 근무지와 대조합니다. |
| 외부 데이터 | 채용공고 예시 3건 | 2026년 11월 20일 [파두](https://careers.fadu.io/ko/o/165374)와 [피에이치에이](https://phcgroup.career.greetinghr.com/ko/o/243629), 21일 [태준제약](https://only.recruiter.co.kr/app/jobnotice/view?jobnoticeSn=263139&systemKindCode=MRS2)의 공고를 수집했습니다. 발췌문을 재배포할 수 있는지는 발행처별로 확인이 필요합니다. | 입력 화면과 회사 이력서에서 경력, 고용형태, 근무지 등의 짧은 발췌와 원문 링크를 보여줍니다. |
| 조사 자료 | 회사 연혁, 인원, 보수 | 한국거래소 KIND, 공공기관 경영정보시스템 ALIO, 기업 홈페이지와 [공공기관 채용정보](https://job.alio.go.kr/recruitview.do?idx=306325)를 참고했습니다. 결산 연도와 인원 집계 시점은 [자료별 원문 및 기준일](research/d1-sources.json)에 적었습니다. | 회사 정보 24건과 시연용 공고 발췌는 조사 기록으로 보관했습니다. |
| 외부 데이터 | 2026년과 2027년 최저임금 | 고용노동부 고시 [제2025-47호](https://www.moel.go.kr/info/lawinfo/instruction/view.do?bbs_seq=20250800121), [제2026-60호](https://www.moel.go.kr/info/lawinfo/instruction/view.do?bbs_seq=20260800150). 이예소가 2026년 11월 21일 원문을 확인했습니다. | 연도별 시급과 월 환산액을 적용 기간과 함께 저장했습니다. |
| 외부 데이터 | 행정구역 명칭과 개편 내역 | [KOSIS 행정구역 현황](https://kosis.kr)(2025년, TX_315_2009_H1009), [전남광주통합특별시법 제7조](https://www.law.go.kr/lsLinkCommonInfo.do?chrClsCd=010202&lsJoLnkSeq=1033748503), [인천광역시 개편 안내](https://www.incheon.go.kr/IC01070101). 통계표 이용 조건과 2026년 개편 내용은 팀의 재확인이 필요합니다. | 공고와 사업장 주소를 행정구역 단위로 비교합니다. |

참가기업 6곳의 조사 자료는 재배포할 수 있다고 이예소가 확인했습니다. 행사 명단, 공시, 기업 자료에 각각 어떤 약관이 적용되는지는 출처 목록에 추가할 예정입니다.

### 서비스와 개발에 사용한 도구

| 구분 | 명칭 | 출처와 이용 조건 | 사용 위치 |
|---|---|---|---|
| 오픈소스 | create-next-app, Next.js, React, Tailwind CSS | [Next.js](https://github.com/vercel/next.js)와 create-next-app 16.4.6, [React](https://github.com/facebook/react)와 React DOM 19.3.0, [Tailwind CSS](https://github.com/tailwindlabs/tailwindcss) 4.3.3과 Turbopack 연동 패키지는 MIT 라이선스를 따릅니다. | 앱의 기본 구조, 서버 요청 처리, 공고 입력 화면과 인쇄 화면 |
| 오픈소스 | TypeScript, Vitest, ESLint | [TypeScript 5.9.3](https://github.com/microsoft/TypeScript)은 Apache-2.0입니다. [Vitest 5.1.1](https://github.com/vitest-dev/vitest), [ESLint 9.39.5](https://github.com/eslint/eslint), eslint-config-next와 [타입 정의 패키지](https://github.com/DefinitelyTyped/DefinitelyTyped)는 MIT입니다. | 타입 오류 검사, 판정 규칙과 화면 테스트, 코드 검사 |
| 오픈소스 | 함께 설치되는 패키지 | [Linux 검사 결과](https://github.com/yslee4601/gonggo-daero/actions/runs/44901325555) 378개 중 7개는 배포 조건을 더 확인해야 합니다. sharp-libvips의 선언은 LGPL-3.0-or-later, caniuse-lite는 CC-BY-4.0, 개발용 axe-core와 lightningcss 계열 5개 항목은 MPL-2.0입니다. [패키지별 확인 기록](THIRD_PARTY.md) | 앱이 사용하는 앞의 두 패키지는 유지하기로 했습니다. 나머지 다섯 항목은 개발 도구에서 사용합니다. |
| 외부 API | Claude Messages API | Anthropic의 유료 API입니다. 서버 기본 모델은 `claude-haiku-5-5`이며, 팀의 [상용 약관](https://www.anthropic.com/legal/commercial-terms) 확인이 남아 있습니다. | AI는 연락처를 가린 공고에서 관련 문장을 뽑습니다. 서버가 원문과 일치하는 문장만 받아 판정합니다. |
| AI 개발 도구 | ChatGPT, Codex, Claude, Claude Code, CodeRabbit | [OpenAI](https://openai.com/policies/), [Anthropic](https://www.anthropic.com/legal/consumer-terms), [CodeRabbit](https://www.coderabbit.ai/legal/terms-of-service)의 계정별 이용 조건을 따릅니다. [Codex CLI](https://github.com/openai/codex)의 라이선스는 Apache-2.0입니다. | 기획과 자료 조사, 코드 작성과 리뷰에 활용했습니다. 모델별 작업과 팀이 검증한 내용은 [AI 활용 기록](AI_USAGE_LOG.md)에 적었습니다. |
| 배포 및 검사 도구 | Vercel, GitHub Actions, Gitleaks, Claude Code Action | [Vercel](https://vercel.com/legal/terms)과 [GitHub](https://docs.github.com/en/site-policy/github-terms/github-terms-of-service)의 이용약관을 따릅니다. [Gitleaks](https://github.com/gitleaks/gitleaks), [Claude Code Action](https://github.com/anthropics/claude-code-action)과 GitHub의 checkout, setup-node, upload-artifact 액션은 MIT입니다. | 서비스 배포, 자동 테스트, 비밀값 검사, 라이선스 목록 작성과 코드 리뷰 |
| 문서 양식과 글꼴 | 대회 지정 양식, 나눔고딕 | [주최 측 소개서 양식](https://drive.google.com/file/d/15gESCgdavnFcTF9xTV_3R2nZyhGbgC-P/view)의 별첨 항목을 따랐습니다. [나눔고딕](https://github.com/google/fonts/tree/main/ofl/nanumgothic)은 SIL OFL 1.1이며 고지문을 PDF에 첨부했습니다. | 별첨 PDF 본문과 표. 웹 서비스는 사용자 기기에 설치된 글꼴을 사용합니다. |
