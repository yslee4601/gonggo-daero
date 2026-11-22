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

## 판정에 참고한 고시와 행정구역 자료

| 이름 | 원문과 기준일 | 사용 범위와 확인 사항 |
|---|---|---|
| 고용노동부 최저임금 고시 | [2026년 적용](https://www.moel.go.kr/info/lawinfo/instruction/view.do?bbs_seq=20250800121), [2027년 적용](https://www.moel.go.kr/info/lawinfo/instruction/view.do?bbs_seq=20260800150) | 예소가 2026년 11월 21일 두 고시를 확인했다. 연도별 시급과 월 환산액, 적용 기간, 출처는 [상수 파일](../data/constants/minimum-wage.json)에 기록했다. |
| 행정구역 현황 및 개편 근거 | [KOSIS](https://kosis.kr) 통계표 TX_315_2009_H1009(2025년), [전남광주통합특별시법 제7조](https://www.law.go.kr/lsLinkCommonInfo.do?chrClsCd=010202&lsJoLnkSeq=1033748503), [인천광역시 개편 안내](https://www.incheon.go.kr/IC01070101) | [근무지 주소를 비교하는 코드](../src/engine/region.ts)에서 2025년 행정구역 명칭과 2026년 개편 내용을 참고했다. 통계표 이용 조건과 2026년 개편 내용은 제출 전에 팀원이 다시 확인해야 한다. [작업 기록](TASKS.md) |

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

## 이미지·글꼴·그 밖의 자원

| 이름 | 만든 곳·출처 | 허가 조건 | 쓰는 곳 |
|---|---|---|---|
| Pretendard | [웹 글꼴](#웹-글꼴) | SIL Open Font License 1.1 | 서비스 화면 |
| 나눔고딕 | [Google Fonts](https://github.com/google/fonts/tree/main/ofl/nanumgothic) | SIL Open Font License 1.1 | 소개서 별첨 PDF |

[소개서 별첨](W3_APPENDIX.md)은 [주최 측 양식](https://drive.google.com/file/d/15gESCgdavnFcTF9xTV_3R2nZyhGbgC-P/view) 12쪽에 맞춰 작성했다. 별첨 PDF에는 [나눔고딕](https://github.com/google/fonts/tree/main/ofl/nanumgothic) 보통체와 굵은체를 사용했으며, 저작권 표시와 SIL OFL 1.1 전문을 파일에 첨부했다.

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

ChatGPT와 Codex 사용에는 [OpenAI의 계정별 정책](https://openai.com/policies/)이 적용된다. [Codex CLI](https://github.com/openai/codex)의 소프트웨어 라이선스는 Apache-2.0이다. Anthropic의 [API 상용 약관](https://www.anthropic.com/legal/commercial-terms)과 [Claude 이용 약관](https://www.anthropic.com/legal/consumer-terms), [CodeRabbit 이용 약관](https://www.coderabbit.ai/legal/terms-of-service)은 서비스와 계정에 따라 적용된다.

앱은 MIT 라이선스의 [create-next-app 16.4.6](https://github.com/vercel/next.js/tree/canary/packages/create-next-app)으로 만들었다. 호스팅에는 [Vercel](https://vercel.com/legal/terms)을, 코드와 라이선스 검사에는 [GitHub Actions](https://docs.github.com/en/site-policy/github-terms/github-terms-of-service)를 사용한다.
