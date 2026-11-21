# 공고대로 소개서 별첨

2026 대한민국 청년 CAREER FAIR AI 해커톤 참가팀 대조군

2026년 11월 22일 검토본

## 팀 구성 및 역할

| 이름 | 역할 | 담당 업무 |
|---|---|---|
| 이예소 | 대표자, 판정 로직 및 서버 개발 | 신입 지원 여부와 실제 근무지를 판단하는 기준 설계. 서버에서 공고의 연락처를 가리고, AI가 인용한 문장을 원문과 대조하는 기능 구현. 최저임금 고시 확인, AI 호출 환경 설정 및 서비스 배포 |
| 강현준 | 팀원, 사용자 화면 개발 및 테스트 | 공고 입력, 회사 선택, 판정 근거와 기준일 조회, 회사 이력서 인쇄 화면 개발. 실제 채용공고 3건을 예시로 연결하고 중복 판정 요청 방지. 코드 변경 시 테스트, 비밀값 검사, 라이선스 검사 자동화 |

두 사람은 본사 주소와 실제 근무지를 구분하는 판정 기준을 정했다. 서비스에 등록한 주소 7건은 두 사람이 각각 원문과 대조했다. [판정 기준 합의 기록](https://github.com/yslee4601/gonggo-daero/pull/4), [회사별 주소 확인표](D1_COMPANY_REVIEW.md)

## 사전 개발 내역과 대회 기간 중 개발 범위

| 구분 | 내용 |
|---|---|
| 해커톤 이전 개발 범위 | 강현준은 사전에 개발한 코드, 디자인, 자료를 재사용한 이력 없음(11월 22일 본인 확인). 이예소의 사전 개발물 재사용 여부는 본인 확인 전 |
| 해커톤 기간 중 개발 범위 | 11월 19일 주제와 판정 기준 수립. 11월 20일부터 21일까지 실제 공고의 신입 지원 여부와 근무지 판정 구현. 회사 선택, 판정 근거와 부스 질문을 담은 회사 이력서 인쇄, 자동 검사 기능 개발 |
| 타 공모전 출품 및 수상 여부 | 공고대로의 타 공모전 출품 및 수상 이력 없음(11월 22일 강현준 확인) |

개발 범위는 [첫 기획 문서](https://github.com/yslee4601/gonggo-daero/commit/b180e76), [11월 22일 기준 코드](https://github.com/yslee4601/gonggo-daero/tree/0f97bdb67bfa765718a9ecff73d10b21c10ff6d8), [개발 및 검증 기록](AI_USAGE_LOG.md)을 기준으로 작성했다.

## 외부 자원과 출처

### 채용공고와 판정에 사용한 자료

| 구분 | 명칭 | 출처와 이용 조건 | 사용 위치 |
|---|---|---|---|
| 외부 데이터 | 박람회 참가기업 명단 | [대한상공회의소 채용상담관](https://korcham-careerfair.com/offline)의 기업별 참가 카드(2026년 11월 20일 확인) | 조사 대상 선정, 현장 상담과 면접 및 온라인 참여 여부 확인 |
| 외부 데이터 | 기업 본사 및 사업장 주소 | [파두](https://kind.krx.co.kr/external/2026/03/18/001358/20260318006296/11011.htm), [파인엠텍](https://kind.krx.co.kr/external/2026/03/18/001619/20260318007495/11011.htm), [피에이치에이](https://kind.krx.co.kr/external/2026/03/18/000288/20260318001559/11011.htm) 사업보고서(2025년 12월 31일 기준). [한국남부발전](https://www.alio.go.kr/organ/organDisclosureDtl.do?apbaId=C0043), [한전원자력연료](https://www.alio.go.kr/organ/organDisclosureDtl.do?apbaId=C0236), [한국로봇산업진흥원](https://www.alio.go.kr/organ/organDisclosureDtl.do?apbaId=C0450)의 ALIO 공시와 [파인엠텍 홈페이지](https://www.finemtec.com/)(2026년 11월 20일 확인) | 본사 주소 6건과 파인엠텍 화성 사업장 주소 1건을 채용공고의 근무지와 대조 |
| 외부 데이터 | 채용공고 예시 3건 | [파두](https://careers.fadu.io/ko/o/165374)와 [피에이치에이](https://phcgroup.career.greetinghr.com/ko/o/243629)는 2026년 11월 20일, [태준제약](https://only.recruiter.co.kr/app/jobnotice/view?jobnoticeSn=263139&systemKindCode=MRS2)은 21일 수집. 발췌문 재배포 허락은 발행처별 확인 필요 | 입력 예시와 회사 이력서에 경력 요건, 고용형태, 근무지에 관한 발췌문과 원문 링크 표시 |
| 조사 자료 | 기업 연혁, 인원, 보수 | 한국거래소 KIND, 공공기관 경영정보시스템 ALIO, 기업 홈페이지, [공공기관 채용정보](https://job.alio.go.kr/recruitview.do?idx=306325). 결산 연도와 인원 집계 시점은 [자료별 기준일](research/d1-sources.json) 참조 | 기업 정보 24건과 시연용 공고 발췌 보관. 기업 정보 24건은 서비스 판정에 미사용 |
| 외부 데이터 | 2026년 및 2027년 최저임금 | 고용노동부 고시 [제2025-47호](https://www.moel.go.kr/info/lawinfo/instruction/view.do?bbs_seq=20250800121), [제2026-60호](https://www.moel.go.kr/info/lawinfo/instruction/view.do?bbs_seq=20260800150)(2026년 11월 21일 이예소 원문 확인) | 보수 대조에 사용할 연도별 시급, 월 환산액, 적용 기간 저장 |
| 외부 데이터 | 행정구역 명칭 및 개편 내역 | [KOSIS 행정구역 현황](https://kosis.kr)(2025년, TX_315_2009_H1009), [전남광주통합특별시법 제7조](https://www.law.go.kr/lsLinkCommonInfo.do?chrClsCd=010202&lsJoLnkSeq=1033748503), [인천광역시 개편 안내](https://www.incheon.go.kr/IC01070101). 통계표 이용 조건과 2026년 개편 내역은 제출 전 재확인 필요 | 공고와 사업장 주소의 시도 및 시군구 비교 |

이예소는 참가기업 6곳의 조사에 사용한 행사 명단, 공시, 기업 자료를 재배포할 수 있다고 확인했다. 자료별 약관명과 근거 링크는 아직 기록하지 않았다.

### 서비스와 개발에 사용한 도구

| 구분 | 명칭 | 출처와 이용 조건 | 사용 위치 |
|---|---|---|---|
| 오픈소스 | 앱 프레임워크와 화면 구성 도구 | [Next.js](https://github.com/vercel/next.js) 및 create-next-app 16.4.6, [React](https://github.com/facebook/react) 및 React DOM 19.3.0, [Tailwind CSS](https://github.com/tailwindlabs/tailwindcss) 및 Turbopack 연동 패키지 4.3.3. 모두 MIT | 앱 기본 구조, 서버 요청 처리, 공고 입력 및 인쇄 화면 |
| 오픈소스 | 타입 검사 및 테스트 도구 | [TypeScript 5.9.3](https://github.com/microsoft/TypeScript)은 Apache-2.0. [Vitest 5.1.1](https://github.com/vitest-dev/vitest), [ESLint 9.39.5](https://github.com/eslint/eslint), eslint-config-next, [타입 정의 패키지](https://github.com/DefinitelyTyped/DefinitelyTyped)는 MIT | 타입 오류 검사, 판정 로직 및 화면 테스트, 코드 정적 검사 |
| 오픈소스 | 하위 의존성 | [Linux 검사 대상](https://github.com/yslee4601/gonggo-daero/actions/runs/44901325555) 378개 중 배포 조건 확인이 필요한 항목은 7개다. sharp-libvips는 LGPL-3.0-or-later를 선언했고, caniuse-lite는 CC-BY-4.0이다. axe-core와 lightningcss 계열 5개 항목은 MPL-2.0이다. [패키지별 확인 기록](THIRD_PARTY.md) | 서비스용 패키지 2개는 사용 유지 결정. 나머지 5개는 개발 도구의 하위 의존성 |
| 외부 API | Claude Messages API | Anthropic 유료 API. 서버 기본 모델은 `claude-haiku-5-5`. 팀의 [상용 약관](https://www.anthropic.com/legal/commercial-terms) 원문 확인 필요 | AI가 연락처를 가린 공고에서 관련 문장을 추출한다. 서버는 원문과 일치하는 문장만 판정에 사용한다. |
| AI 개발 도구 | ChatGPT, Codex, Claude, Claude Code, CodeRabbit | [OpenAI](https://openai.com/policies/), [Anthropic](https://www.anthropic.com/legal/consumer-terms), [CodeRabbit](https://www.coderabbit.ai/legal/terms-of-service)의 계정별 이용 조건 적용. [Codex CLI](https://github.com/openai/codex)는 Apache-2.0 | 기획, 자료 조사, 코드 작성 및 검토. 도구별 작업과 팀의 검증 내역은 [AI 활용 기록](AI_USAGE_LOG.md) 참조 |
| 배포 및 검사 도구 | Vercel, GitHub Actions, Gitleaks, Claude Code Action | [Vercel](https://vercel.com/legal/terms)과 [GitHub](https://docs.github.com/en/site-policy/github-terms/github-terms-of-service)는 서비스 이용약관 적용. [Gitleaks](https://github.com/gitleaks/gitleaks), [Claude Code Action](https://github.com/anthropics/claude-code-action), GitHub의 checkout, setup-node, upload-artifact 액션은 MIT | 서비스 배포, 자동 테스트, 비밀값 검사, 라이선스 목록 작성, 코드 검토 |
| 문서 양식 및 글꼴 | 대회 지정 양식, 나눔고딕 | [주최 측 소개서 양식](https://drive.google.com/file/d/15gESCgdavnFcTF9xTV_3R2nZyhGbgC-P/view) 12쪽. [나눔고딕](https://github.com/google/fonts/tree/main/ofl/nanumgothic)은 SIL OFL 1.1. 라이선스 고지문은 PDF에 첨부 | 별첨 PDF 본문과 표. 웹 서비스는 사용자 기기에 설치된 글꼴 사용 |
