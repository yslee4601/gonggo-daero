# 쓴 외부 자원과 허가 조건

소개서 별첨의 「활용한 외부 자원·출처」 표를 채우는 재료입니다. 라이브러리, 데이터, 이미지, 글꼴을 새로 쓰면 여기에 한 줄을 더합니다.

- 허가 조건은 MIT, Apache-2.0처럼 느슨한 것만 씁니다 (AGENTS.md 9번).
- 허가 조건은 추측하지 않고, 설치된 패키지의 `package.json`과 LICENSE 파일에서 확인해 적습니다.

## 화면에 연결한 채용공고 발췌 (D3·U4)

제목과 경력·고용형태·근무지의 짧은 사실 표기만 사용한다. 표시 위치는 입력 화면과 회사 이력서다. 접수 상태와 수집일은 각 예시에 기록했다. 원문 전체, 이미지, 로고, 첨부 파일은 배포하지 않는다. 각 발행처의 별도 재배포 허락은 확인 대기다.

| 발행처 | 사용한 부분 | 원문 |
|---|---|---|
| 파두 | SSD Product Enablement의 경력·근무지 | [공식 채용](https://careers.fadu.io/ko/o/165374) |
| 태준제약 | 8월 임상팀 공고의 제목과 같은 부서의 구분 | [마감 공고](https://only.recruiter.co.kr/app/jobnotice/view?jobnoticeSn=263139&systemKindCode=MRS2) |
| 피에이치에이 | 레이더 S/W개발의 경력·고용형태·근무지 | [공식 채용](https://phcgroup.career.greetinghr.com/ko/o/243629) |


## 근무지 대조에 추가한 공개 자료

- [금융감독원 DART 기업개황](https://dart.fss.or.kr/dsae001/main.do)의 공개 검색 화면에서 회사명으로 법인을 조회하고, 같은 공시회사명의 주소 필드를 읽는다. 화면에는 조회일과 해당 법인의 원문을 연결한다. 법인명만 전송한다. 명칭이 모호하거나 조회에 실패하면 공시 주소를 확정하지 않는다. HTML 해석에는 기존 MIT 라이선스의 parse5 8.1.1을 사용한다.
  - 2026-11-23 확인한 [robots.txt](https://dart.fss.or.kr/robots.txt)의 제한 목록에 현재 조회 경로 두 개는 없었다. 웹 화면의 자동 이용을 명시적으로 허용하는 조건은 확인 전이다. [OpenDART 기업개황 API](https://opendart.fss.or.kr/guide/detail.do?apiGrpCd=DS001&apiId=2019002)는 주소 필드와 인증키를 명시한다. 그 [이용약관](https://opendart.fss.or.kr/intro/terms.do)은 오픈API에 적용된다.
- [한국산업단지공단 전국등록공장현황](https://www.data.go.kr/data/15105482/fileData.do)은 공공데이터포털에서 무료로 제공하며 이용허락범위는 제한 없음이다. 2025-12-31 스냅샷에서 법인 표기와 도로명·건물번호가 있는 130,463개 회사명·주소 조합만 추출했다. 공고의 주소와 맞는 항목에 기준일과 원문 링크를 표시한다. 공장의 실제 채용·배치 여부는 이 자료로 알 수 없다.
- 갱신용 원본은 [공단 배포 ZIP](https://www.data.go.kr/cmm/cmm/fileDownload.do?atchFileId=FILE_000000007694518&fileDetailSn=1)이다. 이 버전은 저장소 루트에서 `python scripts/build-factory-index.py <원본 ZIP 경로>`로 재생성한다. 새 기준일을 도입할 때는 원본 해시, 파일명과 화면의 기준일을 함께 갱신한다.

## 공고 이미지 OCR

사용자가 선택한 PNG·JPG에 이름과 연락처를 가렸다고 확인하면, 네이버 클라우드 CLOVA General OCR로 캡처의 픽셀을 보내고 읽은 글을 본문에 넣는다. General 도메인에서 표 추출을 사용한다. 서버 환경변수 `CLOVA_OCR_INVOKE_URL`과 `CLOVA_OCR_SECRET`은 로컬에서는 Git에서 제외한 `.env.local`에, Vercel에서는 Production 전용 Secret에 보관한다.

운영에서는 `https://gonggo-daero.vercel.app`에서 온 같은 출처의 요청을 허용한다. 로컬 개발에서는 루프백 주소를 허용한다. 미리보기에는 이미지 첨부를 표시하지 않는다. 분당 요청 제한은 서버 인스턴스 단위로 동작하며, 네이버 요금은 서비스 플랜의 글자·표 추출 사용량에 따라 계산한다. [공식 API](https://api.ncloud-docs.com/docs/ai-application-service-ocr-ocr) · [데이터 처리와 과금](https://guide.ncloud-docs.com/docs/clovaocr-faq)

## 오픈소스 라이브러리

`package.json`에 직접 적힌 것만 모았습니다. 이들이 끌어오는 하위 패키지는 P5의 자동 목록으로 따로 확인합니다.

| 이름 | 버전 | 허가 조건 | 링크 | 쓰는 곳 | 확인한 날 |
|---|---|---|---|---|---|
| Next.js (`next`) | 16.4.6 | MIT | https://github.com/vercel/next.js | 앱 틀 (화면과 서버) | 2026-11-20 |
| React (`react`, `react-dom`) | 19.3.0 | MIT | https://github.com/react/react | 화면 | 2026-11-20 |
| Tailwind CSS (`tailwindcss`, `@tailwindcss/turbopack`) | 4.3.3 | MIT | https://github.com/tailwindlabs/tailwindcss | 화면 꾸미기 | 2026-11-20 |
| TypeScript (`typescript`) | 5.9.3 | Apache-2.0 | https://github.com/microsoft/TypeScript | 개발 도구 (타입 검사) | 2026-11-20 |
| parse5 | 8.1.1 | MIT | https://github.com/inikulin/parse5 | 평가용 공고 HTML에서 칸과 글자 읽기 | 2026-11-22 |
| Vitest (`vitest`) | 5.1.1 | MIT | https://github.com/vitest-dev/vitest | 개발 도구 (테스트) | 2026-11-20 |
| Happy DOM (`happy-dom`) | 21.0.4 | MIT | https://github.com/capricorn86/happy-dom | 개발 도구 (공고 이미지 첨부와 회사 선택 후 재제출 테스트) | 2026-11-23 |
| ESLint (`eslint`) | 9.39.5 | MIT | https://github.com/eslint/eslint | 개발 도구 (코드 검사) | 2026-11-20 |
| eslint-config-next | 16.4.6 | MIT | https://github.com/vercel/next.js/tree/canary/packages/eslint-config-next | 개발 도구 (코드 검사 규칙) | 2026-11-20 |
| 타입 정의 (`@types/node`, `@types/react`, `@types/react-dom`) | 24.19.2 / 19.3.0 / 19.3.0 | MIT | https://github.com/DefinitelyTyped/DefinitelyTyped | 개발 도구 (타입 정의) | 2026-11-20 |

## 자동 검사 도구 (P5)

| 이름 | 버전·고정 커밋 | 허가 조건 | 출처 | 쓰는 곳 |
|---|---|---|---|---|
| Gitleaks | 8.30.1 | MIT | https://github.com/gitleaks/gitleaks/tree/v8.30.1 | 전체 커밋 이력의 비밀값 검사. 공식 배포 파일의 SHA-256을 검증 |
| actions/checkout | v5, `fbc6f3992d24b796d5a048ff273f7fcc4a7b6c09` | MIT | https://github.com/actions/checkout | 코드·커밋 이력 읽기 |
| actions/setup-node | v7.1.0, `949feb2413d6458794dcd2491c4babbbce0c15c1` | MIT | https://github.com/actions/setup-node | `.nvmrc`의 Node와 npm 캐시 준비 |
| actions/upload-artifact | v7.0.2, `cf430e030ddbb5b0abf93d22962f4752f3646cd9` | MIT | https://github.com/actions/upload-artifact | 허가 조건 목록과 SBOM 보관 |

위 허가 조건은 공식 저장소의 LICENSE로 2026-11-20 확인했다.
직접·하위 의존성의 자동 허가 조건 목록은 PR의 `License inventory` 작업 요약과
`p5-license-inventory` 첨부 파일에서 확인한다. 생성에는
[npm 내장 SBOM 명령](https://docs.npmjs.com/cli/v11/commands/npm-sbom/)을 사용한다.
자료 범위와 사람이 확인할 항목은 [README의 PR 자동 검사](../README.md#pr-자동-검사-p5)에 적었다.

### 하위 의존성 사용 결정과 원문 확인

[0fa1e60의 Linux CI 보고서](https://github.com/yslee4601/gonggo-daero/actions/runs/44699715547)의
패키지 378개 중 다음 7개는 기본 허가 조건 목록 밖이라 사람 확인 대상으로 표시됐다.
새 실행에서는 해당 실행의 첨부 파일을 다시 확인한다. 운영체제별 선택 패키지 수는 다를 수 있다.

**앱 의존성 2개 — 사용 수용 (현준, 2026-11-20).** 기존 Next.js가 끌어오는
하위 패키지이므로 두 패키지를 유지하기로 결정했다. 새 직접 의존성을 추가한 것은 아니다.
AGENTS.md 9번의 느슨한 허가 조건 원칙에 대해 이 두 기존 하위 패키지에 한정한 예외로 기록한다.
사용 결정과 라이선스 원문·배포 조건 확인은 구분한다. 다음 상태는 2026-11-20 Codex가
설치 원본을 대조한 결과이며, 사람이 배포 조건을 확인했다는 기록은 아니다.

| 패키지 | 버전 | 선언된 허가 조건 | 파일 확인 상태 | 원본 저장소 |
|---|---|---|---|---|
| @img/sharp-libvips-linux-x64 | 1.3.4 | LGPL-3.0-or-later (선언만 확인·미검증) | 별도 검증 폴더에 설치 훅 없이 설치한 원본의 package.json 선언 확인. LICENSE 파일이 없어 원문 검증 미완료 | https://github.com/lovell/sharp-libvips |
| caniuse-lite | 1.0.30001826 | CC-BY-4.0 | 프로젝트에 설치된 package.json과 LICENSE의 Attribution 4.0 International 문구 대조 완료(AI). 사람의 배포 조건 확인 대기 | https://github.com/browserslist/caniuse-lite |

Linux 전용 sharp 패키지는 프로젝트 의존성을 바꾸지 않고 검증 폴더에서 플랫폼 검사만
건너뛰어 설치했으며 실행하지 않았다. README의 Licensing 절도 읽었으나 LICENSE 원문 확인을
대신하지 않으므로 이 패키지는 **미검증**으로 유지한다.

**개발 도구 5개 — 원문 확인 대기.** 아래는 보고서의 선언 정보이며, 이번 두 앱 의존성의
사용 결정에 포함하지 않는다. 원문·배포 조건 검토와 사용 승인 완료 여부는 아직 기록되지 않았다.

| 패키지 | 버전 | 선언된 허가 조건 | 용도 | 원본 저장소 |
|---|---|---|---|---|
| axe-core | 4.14.1 | MPL-2.0 | 개발 도구 | https://github.com/dequelabs/axe-core |
| lightningcss | 1.32.0 | MPL-2.0 | 개발 도구 | https://github.com/parcel-bundler/lightningcss |
| lightningcss | 1.33.0 | MPL-2.0 | 개발 도구 | https://github.com/parcel-bundler/lightningcss |
| lightningcss-linux-x64-gnu | 1.32.0 | MPL-2.0 | 개발 도구 | https://github.com/parcel-bundler/lightningcss |
| lightningcss-linux-x64-gnu | 1.33.0 | MPL-2.0 | 개발 도구 | https://github.com/parcel-bundler/lightningcss |

## 외부 데이터·API

| 이름 | 제공 기관 | 허가 조건 | 기준일 | 쓰는 곳 |
|---|---|---|---|---|
| Claude API (Messages API) | Anthropic | 유료 API. Anthropic의 API 이용 약관을 따른다(사람이 원문 확인 ☐). 키는 환경변수 `ANTHROPIC_API_KEY`로만 읽는다 | 2026-11-20 | `src/lib/ai/client.ts`: 공고에서 문장 뽑기. 보내기 전에 연락처를 가린다 |
| 박람회 현장 참가기업 카드 | 대한상공회의소 채용박람회 공식 사이트 | 공개 열람 자료. 사실값만 수집. 재배포할 수 있다고 사람이 확인함(예소가 알려 옴, 2026-11-21). ☐ 근거가 되는 약관·조건의 이름과 주소는 사람이 이 칸에 적기. 로고·이미지·페이지 전문 미포함 | 2026-11-20 관찰 | D1 수집안과 `data/companies`의 현장·면접·온라인 구분(지금은 판정과 화면에 쓰지 않음). [출처](https://korcham-careerfair.com/) |
| 상장사 2025년 사업보고서 3건 | 한국거래소 KIND에 제출된 파두·파인엠텍·피에이치에이 공시 | 공시 사실값과 출처만 수집. 재배포할 수 있다고 사람이 확인함(예소가 알려 옴, 2026-11-21). ☐ 근거가 되는 약관·조건의 이름과 주소는 사람이 이 칸에 적기. 보고서 전문 미포함 | 2025-12-31 | `data/companies`(앱의 근무지 판정에 쓰는 본사 주소 3개: 파두, 파인엠텍, 피에이치에이), `data/company-candidates`(나머지 사실, 확인 전), [원문 확인표](D1_COMPANY_REVIEW.md) |
| 공공기관 일반현황·보수·직원 현황 | ALIO, 한국남부발전·한전원자력연료·한국로봇산업진흥원 공시 | 공개 열람 자료. 재배포할 수 있다고 사람이 확인함(예소가 알려 옴, 2026-11-21). ☐ 근거가 되는 약관·조건의 이름과 주소는 사람이 이 칸에 적기 (공공누리 유형 포함). 공시 전문·담당자 정보 미포함 | 보수 2025-12-31, 직원 2026-09-30, 일반현황 2026-11-20 관찰 | `data/companies`(앱의 근무지 판정에 쓰는 본사 주소 3개: 한국남부발전, 한전원자력연료, 한국로봇산업진흥원), D1 수집안(나머지 사실, 확인 전). [공시별 출처·제출일](research/d1-sources.json) |
| 기업 공식 주소·채용공고의 기본 정보 일부 | 파두·파인엠텍 공식 사이트, PHC Group의 피에이치에이 공고, JOB-ALIO | 최소 사실값·부분 발췌. 전문·이미지 미포함. 재배포할 수 있다고 사람이 확인함(예소가 알려 옴, 2026-11-21). ☐ 근거가 되는 약관·조건의 이름과 주소는 사람이 이 칸에 적기 | 2026-11-20 관찰, 공고별 게시·마감일 별도 | `data/companies`(앱의 근무지 판정에 쓰는 파인엠텍 화성 사업장 주소 1개. 출처: 파인엠텍 공식 홈페이지), `data/company-candidates`, `data/sample-candidates`(앱에 미연결), [시연안](D1_DEMO.md) |
| 공공기관 채용공고 30건의 기본 정보 | JOB-ALIO 공공기관 채용정보. 각 공고의 원문 링크는 평가 파일에 기록 | [잡알리오 저작권 정책](https://job.alio.go.kr/mobile2021/copyright.do)은 제공 공공데이터의 영리 목적 이용을 포함한 자유로운 활용을 안내한다. 비공개 정보와 정당한 허락이 없는 제3자 권리 자료는 제외한다. Q1은 기관·제목·채용 분류 등 다섯 칸·날짜·원문 주소와 자체 평가 결과를 공개한다. 결과에는 근거로 삼은 짧은 표기가 일부 있다. 기관이 작성한 본문 전체·첨부물·연락처는 배포 대상에서 뺐다. [공공데이터포털 채용정보 조회서비스](https://www.data.go.kr/data/15125273/openapi.do)도 해당 API의 이용허락범위를 ‘제한 없음’으로 표시한다. Q1의 수집처는 잡알리오 웹페이지다. ☐ 사람이 웹페이지 저작권 정책 원문을 열어 Q1 공개 항목과 짧은 인용의 재배포 조건을 확인한 뒤 확인자와 날짜를 적는다. | 2026-11-21 수집 (등록일 2026-08-25 ~ 11-20) | `eval/q1/postings.json`, [Q1 결과](../eval/q1/README.md). 앱에서는 쓰지 않음 |

위 표에서 박람회 카드, 사업보고서, 공공기관 공시, 기업 공식 주소·공고 일부의 네 줄은 AI 수집안(D1)에서 시작했다. 주소 7개는 두 사람이 원문을 확인해 `data/companies`로 옮겼고(2026-11-21) 앱의 근무지 판정에 쓰인다. 이용·배포 조건은 사람이 확인했고 재배포할 수 있다고 예소가 알려 왔다(2026-11-21). 자료별 근거(약관·조건의 이름과 주소)는 위 표의 ☐에 사람이 적는다. 주소가 아닌 나머지 사실은 확인 전이고 앱에서 읽지 않는다. 공공기관 채용공고 30건(Q1)은 이 확인에 들어 있지 않다. 그 줄의 재배포 조건은 따로 확인할 일로 남아 있다.
원문 URL·찾을 절·관찰일·제출일은 [D1 출처 목록](research/d1-sources.json)에 있다.

### D2 회사 자료

현장 부스 18곳의 확인에 사용한 자료다. 저장소에는 확인할 값, URL과 찾을 위치를 기록했다. 출처별 원문 주소는 [D2 확인표](D2_COMPANY_REVIEW.md)와 [원문 목록](research/d2-sources.json)에 있다.

| 자료 | 발행처와 쓰임 | 이용 조건 확인 상태 |
|---|---|---|
| 현장 채용상담관 | 대한상공회의소 행사 카드의 참가명·면접·온라인 태그와 연결 주소 | D2 발행처별 공개 재배포 범위는 사람 확인 대기 |
| 기업·기관 공시 | 한국거래소 KIND, 금융감독원 DART, ALIO. 법인·주소·공시 기간·인원·금액 대조 | D2에 사용한 자료별 약관 및 공공누리 표시는 사람 확인 대기 |
| 외국인투자기업정보 | 산업통상부 외국인투자기업정보에서 국내 법인명 및 주소 대조 | 원문 열람. 공개 재사용 조건은 사람 확인 대기 |
| 병역지정업체정보 | 병무청 산업지원 병역일터에서 오토닉스 서울 R&D센터 소재지 대조 | 원문 열람. 공개 재사용 조건은 사람 확인 대기 |
| 진천군 사업장폐기물 신고현황 | 선일다이파스 사업장 한 곳의 도로명주소와 기준일 대조 | 공공데이터포털에 ‘이용허락범위 제한 없음’으로 표시. [데이터 상세](https://www.data.go.kr/data/15061975/fileData.do) |
| 회사·기관이 게시한 자료 | 사업장 안내, 공식 채용 사이트, 회사가 게시한 앱 소개, 메리츠금융지주 경영공시에서 해당 법인의 값 대조 | 발행처별 공개 재배포 범위는 사람 확인 대기. 원문 파일·이미지는 수록하지 않음 |

## 이미지·글꼴·그 밖의 자원

| 이름 | 만든 곳·출처 | 허가 조건 | 쓰는 곳 |
|---|---|---|---|
| (없음. 글꼴은 기기에 있는 기본 글꼴을 씁니다) | | | |

## Claude 자동 검토에 쓰는 도구

| 이름 | 고정 버전 | 허가 조건 | 링크 | 쓰는 곳 | 확인한 날 |
|---|---|---|---|---|---|
| anthropics/claude-code-action | v1.0.284, `c84e279f859e2591391e95bd309286eb111c345f` | MIT | https://github.com/anthropics/claude-code-action | PR 자동 검토 실행 (Claude Opus 5.5, 구독 토큰) | 2026-11-20 |
| actions/checkout | v5, `fbc6f3992d24b796d5a048ff273f7fcc4a7b6c09` | MIT | https://github.com/actions/checkout | 검토할 코드 읽기 | 2026-11-20 |

허가 조건은 각 공식 저장소의 LICENSE로 확인했다. 쓰는 법은 [CLAUDE_REVIEW.md](CLAUDE_REVIEW.md)에 있다.

## 웹 글꼴

[Pretendard 1.3.9](https://github.com/orioncactus/pretendard/releases/tag/v1.3.9)의 가변 WOFF2를 화면에 사용한다. SIL Open Font License 1.1이며, [저작권 표시와 허가 전문](../public/fonts/LICENSE-Pretendard.txt)을 함께 배포한다.

## AI 모델·개발 도구

어떤 AI를 어디에 썼는지는 [AI_USAGE_LOG.md](AI_USAGE_LOG.md)에 적습니다.
