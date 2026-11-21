# 공고대로 · 팀 구성 및 사전 개발 내역 고지

2026 대한민국 청년 CAREER FAIR AI 해커톤 | 팀 대조군 | 2026. 11. 22. 검토본

## 팀 구성 및 역할

| 이름 | 역할 | 담당 업무 |
|---|---|---|
| 이예소 | 대표자 · 판정 규칙 및 서버 | 신입 지원 여부와 근무지를 판정하는 기준을 정하고, 공고에서 연락처를 가린 뒤 AI가 뽑은 문장을 원문과 대조하는 흐름을 담당했다. 최저임금 고시를 확인하고 Vercel 프로젝트와 AI 호출 환경을 설정했다. |
| 강현준 | 팀원 · 사용자 화면 및 검증 | 공고 입력부터 회사 후보 선택, 원문·기준일 확인, 회사 이력서 한 장 인쇄까지의 화면을 담당했다. 실제 공고 예시 3건을 연결하고, 중복 판정 요청 방지와 테스트·비밀값·라이선스 자동 검사를 구성했다. |

두 사람은 본사와 실제 근무지를 구분하는 규칙을 합의했다. 현장 참가기업 6곳의 주소 7개를 각각 원문과 대조한 뒤 정식 자료에 반영했다. [규칙 합의 기록](https://github.com/yslee4601/gonggo-daero/pull/4) · [주소 확인 기록](D1_COMPANY_REVIEW.md)

## 기존 개발물·사전 개발 내역

| 구분 | 내용 |
|---|---|
| 해커톤 이전 개발 범위 | 강현준은 대회 전에 직접 만든 코드·디자인·자료 중 공고대로에 재사용한 것이 없다(2026. 11. 22. 본인 확인). 이예소의 사전 개발 및 재사용 범위는 본인 확인 대기다. |
| 해커톤 기간 중 개발 범위 | 11월 19일부터 주제·판정 기준을 정리했다. 11월 20~21일에는 신입·근무지 판정, 개인정보 가림과 원문 대조, 회사 선택, 근거·부스 질문을 담은 인쇄 화면, 실제 공고 예시와 자동 검사를 구현했다. 최초 킥오프 문서와 반영된 변경 기록을 보존했다. |
| 타 공모전 출품·수상 여부 | 공고대로의 타 공모전 출품 이력과 수상 이력은 모두 없다(2026. 11. 22. 강현준 확인). |

개발 범위는 첫 킥오프 커밋과 11월 22일 확인한 기본 브랜치 버전에 맞췄다. [킥오프](https://github.com/yslee4601/gonggo-daero/commit/b180e76) · [기준 버전 0f97bdb](https://github.com/yslee4601/gonggo-daero/tree/0f97bdb67bfa765718a9ecff73d10b21c10ff6d8) · [개발 과정과 검증 기록](AI_USAGE_LOG.md)

## 활용한 외부 자원·출처

### 공고와 대조 자료

| 구분 | 명칭 | 출처·라이선스 | 사용 위치 |
|---|---|---|---|
| 외부 데이터 | 현장 채용상담관 참가기업 카드 | [대한상공회의소 채용상담관](https://korcham-careerfair.com/offline). 2026. 11. 20. 관찰. D1 자료의 재배포 가능 여부는 예소가 확인했다고 기록했다. 근거 약관명·URL 기입 대기. | 조사 대상 선정, 회사 자료의 현장·면접·온라인 참가 구분 |
| 외부 데이터 | 상장사 본사 주소, 공공기관 본사 주소, 기업 사업장 주소 | KIND 2025년 사업보고서([파두](https://kind.krx.co.kr/external/2026/03/18/001358/20260318006296/11011.htm)·[파인엠텍](https://kind.krx.co.kr/external/2026/03/18/001619/20260318007495/11011.htm)·[피에이치에이](https://kind.krx.co.kr/external/2026/03/18/000288/20260318001559/11011.htm)), ALIO([남부발전](https://www.alio.go.kr/organ/organDisclosureDtl.do?apbaId=C0043)·[한전원자력연료](https://www.alio.go.kr/organ/organDisclosureDtl.do?apbaId=C0236)·[로봇산업진흥원](https://www.alio.go.kr/organ/organDisclosureDtl.do?apbaId=C0450)), [파인엠텍 홈페이지](https://www.finemtec.com/). 공시 기준 2025. 12. 31., 홈페이지·기관 현황 관찰 2026. 11. 20. D1 재배포 가능 확인 기록 있음. 자료별 조건 근거 기입 대기. | 회사 확인 및 근무지 대조. 6개 법인의 본사 주소 각 1개와 파인엠텍 화성 사업장 주소 1개 |
| 외부 데이터 | 실제 채용공고 발췌 3건 | [파두](https://careers.fadu.io/ko/o/165374)·[피에이치에이](https://phcgroup.career.greetinghr.com/ko/o/243629) 11. 20. 수집, [태준제약](https://only.recruiter.co.kr/app/jobnotice/view?jobnoticeSn=263139&systemKindCode=MRS2) 11. 21. 수집(2026년). 각 발행처의 발췌 재배포 허락은 확인 대기. | 공고 입력 예시와 회사 이력서에 제목·경력·고용형태·근무지의 짧은 발췌 및 원문 링크 표시 |
| 외부 데이터 | D1 조사 후보 자료 | 위 KIND·ALIO·기업 사이트, [JOB-ALIO](https://job.alio.go.kr/recruitview.do?idx=306325) 등. 2025년 결산, 2026년 3분기 인원 등 값마다 기준일이 다르다. D1 이용 근거 기입 대기. [원문·기준일 목록](research/d1-sources.json) | 회사의 설립·인원·보수 등 후보 사실 24건과 시연 공고 발췌를 조사 기록에 보관. 서비스에서 읽는 회사 사실은 위 주소 7건 |
| 외부 데이터 | 2026·2027년 적용 최저임금 고시 | 고용노동부 [제2025-47호](https://www.moel.go.kr/info/lawinfo/instruction/view.do?bbs_seq=20250800121)·[제2026-60호](https://www.moel.go.kr/info/lawinfo/instruction/view.do?bbs_seq=20260800150). 예소가 2026. 11. 21. 고시 원문 확인. 고시 식별자·적용 기간·수치 인용. | 연도별 시급과 월 환산액을 보수 대조용 상수로 보관 |
| 외부 데이터 | 행정구역 명칭·개편 자료 | [KOSIS](https://kosis.kr) 「행정구역 현황」(TX_315_2009_H1009, 2025년), [전남광주통합특별시법 제7조](https://www.law.go.kr/lsLinkCommonInfo.do?chrClsCd=010202&lsJoLnkSeq=1033748503), [인천광역시 개편 안내](https://www.incheon.go.kr/IC01070101). 지역명·대응 관계만 참조. 통계표 이용 조건 및 2026년 변경 사항 사람 재확인 대기. | 공고·사업장 주소의 시도와 시군구를 비교할 때 사용 |

### 소프트웨어·AI·제작 도구

| 구분 | 명칭 | 출처·라이선스 | 사용 위치 |
|---|---|---|---|
| 오픈소스·템플릿 | create-next-app·Next.js 16.4.6, React·React DOM 19.3.0, Tailwind CSS 4.3.3 | [Next.js](https://github.com/vercel/next.js) · [React](https://github.com/facebook/react) · [Tailwind CSS](https://github.com/tailwindlabs/tailwindcss). MIT. Tailwind의 Turbopack 패키지 포함. | 초기 앱 틀, 서버 경로, 입력·판정·인쇄 화면과 스타일 |
| 오픈소스 | TypeScript, Vitest, ESLint, 타입 정의 | [TypeScript 5.9.3](https://github.com/microsoft/TypeScript) Apache-2.0. [Vitest 5.1.1](https://github.com/vitest-dev/vitest), [ESLint 9.39.5](https://github.com/eslint/eslint), eslint-config-next, [타입 정의](https://github.com/DefinitelyTyped/DefinitelyTyped) MIT. | 타입 검사, 판정 규칙·입력·화면 테스트, 코드 정적 검사 |
| 오픈소스 | 하위 패키지와 배포 조건 | Linux 검사 378개 중 7개가 사람 확인 대상. sharp-libvips는 LGPL-3.0-or-later 선언, caniuse-lite는 CC-BY-4.0. 개발용 axe-core·lightningcss 계열 5개 항목은 MPL-2.0. [개별 버전·확인 상태](THIRD_PARTY.md) · [검사 결과](https://github.com/yslee4601/gonggo-daero/actions/runs/44901325555) | 빌드·배포와 개발 도구의 하위 의존성. 앱 의존성 2개는 팀 사용 결정 기록이 있고, 사람의 배포 조건 확인은 남아 있음 |
| 외부 API·AI 모델 | Anthropic Claude Messages API | [Anthropic 상용 약관](https://www.anthropic.com/legal/commercial-terms) 적용, 유료 호출. 서버 기본 모델은 `claude-haiku-5-5`. 팀의 약관 원문 확인 대기. | 공고의 연락처를 가리고 문장 후보를 추출. 인용문 일치 검사와 최종 판정은 코드가 수행 |
| AI 모델·개발 도구 | ChatGPT·Codex, Claude·Claude Code, CodeRabbit | [OpenAI 이용 정책](https://openai.com/policies/), [Codex CLI](https://github.com/openai/codex) Apache-2.0, [Anthropic 약관](https://www.anthropic.com/legal/consumer-terms), [CodeRabbit 약관](https://www.coderabbit.ai/legal/terms-of-service). 각 서비스는 계정별 이용 조건 적용. | 기획·자료 조사·구현·테스트·PR 검토 보조. 도구별 모델·작업과 팀의 확인 기록은 [AI 활용 기록](AI_USAGE_LOG.md)에 수록 |
| 배포·개발 도구 | Vercel, GitHub Actions, Gitleaks, Claude Code Action | [Vercel 약관](https://vercel.com/legal/terms) · [GitHub 약관](https://docs.github.com/en/site-policy/github-terms/github-terms-of-service). [Gitleaks](https://github.com/gitleaks/gitleaks), [Claude Code Action](https://github.com/anthropics/claude-code-action), checkout·setup-node·upload-artifact 액션은 MIT. | 서비스 호스팅, 테스트·비밀값 검사, 라이선스 목록 생성, PR 자동 검토 |
| 템플릿·글꼴 | 주최 측 프로젝트 소개서 양식, 나눔고딕 | [대회 지정 양식](https://drive.google.com/file/d/15gESCgdavnFcTF9xTV_3R2nZyhGbgC-P/view) 별첨 항목 사용. [나눔고딕 배포본 및 고지문](https://github.com/google/fonts/tree/main/ofl/nanumgothic) SIL OFL 1.1. PDF에 고지문 첨부. | 소개서 별첨 PDF. 웹 서비스 기준 버전에서는 사용자 기기에 설치된 글꼴 사용 |
