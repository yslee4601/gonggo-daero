# 쓴 외부 자원과 허가 조건

소개서 별첨의 「활용한 외부 자원·출처」 표를 채우는 재료입니다. 라이브러리, 데이터, 이미지, 글꼴을 새로 쓰면 여기에 한 줄을 더합니다.

- 허가 조건은 MIT, Apache-2.0처럼 느슨한 것만 씁니다 (AGENTS.md 9번).
- 허가 조건은 추측하지 않고, 설치된 패키지의 `package.json`과 LICENSE 파일에서 확인해 적습니다.

## 오픈소스 라이브러리

`package.json`에 직접 적힌 것만 모았습니다. 이들이 끌어오는 하위 패키지는 P5의 자동 목록으로 따로 확인합니다.

| 이름 | 버전 | 허가 조건 | 링크 | 쓰는 곳 | 확인한 날 |
|---|---|---|---|---|---|
| Next.js (`next`) | 16.4.6 | MIT | https://github.com/vercel/next.js | 앱 틀 (화면과 서버) | 2026-11-20 |
| React (`react`, `react-dom`) | 19.3.0 | MIT | https://github.com/react/react | 화면 | 2026-11-20 |
| Tailwind CSS (`tailwindcss`, `@tailwindcss/turbopack`) | 4.3.3 | MIT | https://github.com/tailwindlabs/tailwindcss | 화면 꾸미기 | 2026-11-20 |
| TypeScript (`typescript`) | 5.9.3 | Apache-2.0 | https://github.com/microsoft/TypeScript | 개발 도구 (타입 검사) | 2026-11-20 |
| Vitest (`vitest`) | 5.1.1 | MIT | https://github.com/vitest-dev/vitest | 개발 도구 (테스트) | 2026-11-20 |
| ESLint (`eslint`) | 9.39.5 | MIT | https://github.com/eslint/eslint | 개발 도구 (코드 검사) | 2026-11-20 |
| eslint-config-next | 16.4.6 | MIT | https://github.com/vercel/next.js/tree/canary/packages/eslint-config-next | 개발 도구 (코드 검사 규칙) | 2026-11-20 |
| 타입 정의 (`@types/node`, `@types/react`, `@types/react-dom`) | 24.19.2 / 19.3.0 / 19.3.0 | MIT | https://github.com/DefinitelyTyped/DefinitelyTyped | 개발 도구 (타입 정의) | 2026-11-20 |

## 외부 데이터·API

| 이름 | 제공 기관 | 허가 조건 | 기준일 | 쓰는 곳 |
|---|---|---|---|---|
| (쓰게 되면 적기) | | | | |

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

## Codex 리뷰 도구

| 이름 | 고정 버전 | 허가 조건 | 링크 | 쓰는 곳 | 확인한 날 |
|---|---|---|---|---|---|
| actions/checkout | v5, `fbc6f3992d24b796d5a048ff273f7fcc4a7b6c09` | MIT | https://github.com/actions/checkout | Codex 리뷰용 소스 읽기 | 2026-11-20 |
| actions/github-script | v7, `f28e40c7f34bde8b3046d885e986cb6290c5673b` | MIT | https://github.com/actions/github-script | 요청 권한 확인, 리뷰 게시 | 2026-11-20 |
| Codex CLI (`codex.exe`) | 0.169.1 (설치된 CLI에서 확인) | Apache-2.0 (CLI 소스) | https://github.com/openai/codex/tree/rust-v0.169.1 | ChatGPT 구독 인증으로 GPT-6.2 Astra 리뷰 실행 | 2026-11-20 |

Codex CLI는 설치된 데스크톱 앱 26.1111.9664에 동봉된 실행 파일의 `codex --version`으로
0.169.1을 확인했다. 동봉 폴더에는 CLI 전용 LICENSE 파일이 없어, 같은 버전의
[공식 패키지 메타데이터](https://www.npmjs.com/package/@openai/codex/v/0.169.1)와
[소스 LICENSE](https://github.com/openai/codex/blob/rust-v0.169.1/LICENSE)를 대조해
Apache-2.0을 확인했다. 이 기록은 CLI 소스의 허가 조건이며 데스크톱 앱 전체의 배포 조건을 뜻하지 않는다.

## AI 모델·개발 도구

어떤 AI를 어디에 썼는지는 [AI_USAGE_LOG.md](AI_USAGE_LOG.md)에 적습니다.
