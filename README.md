# 공고대로

채용공고 한 건과 조건 하나를 받으면, 공고 문장을 공식 자료와 대조해 네 가지 중 하나로 판정하고 근거와 부스 질문을 보여 주는 웹 서비스입니다.

2026 대한민국 청년 CAREER FAIR AI 해커톤에 내는 프로젝트입니다 (팀 대조군).

공개 주소: https://gonggo-daero.vercel.app

## 문서

- [AGENTS.md](AGENTS.md): 사람과 AI가 함께 지키는 작업 규칙
- [docs/PROJECT_BRIEF.md](docs/PROJECT_BRIEF.md): 기준 문서 (판정 규칙, 자료 약속)
- [docs/TASKS.md](docs/TASKS.md): 할 일과 일정
- [docs/AI_USAGE_LOG.md](docs/AI_USAGE_LOG.md): AI 활용 기록
- [docs/THIRD_PARTY.md](docs/THIRD_PARTY.md): 쓴 외부 자원과 허가 조건

## 내 컴퓨터에서 돌리기

Node.js 26이 필요합니다. Vercel 배포 환경과 같은 버전입니다. nvm을 쓴다면 이 폴더에서 `nvm use`로 맞출 수 있습니다.

```bash
npm install
npm run dev        # http://localhost:3000 에서 화면 보기
npm test           # 테스트
npm run check:data # 회사 사실 파일(data/companies) 점검
npm run lint       # 코드 검사
npm run typecheck  # 타입 검사
npm run build      # 배포용 빌드
```

키 같은 비밀값은 코드에 적지 않습니다. 내 컴퓨터에서는 `.env.local`에, 배포할 때는 Vercel 환경변수에 넣습니다. `.env`로 시작하는 파일은 저장소에 올라가지 않습니다.

## PR 자동 검사 (P5)

PR의 Checks에서 `Tests`, `Secret scan`, `License inventory`를 확인합니다.
테스트·린트·타입 검사, 병합 커밋을 포함한 전체 이력의 비밀값 검사,
직접·하위 의존성과 개발 도구의 허가 조건 목록을 각각 실행합니다.
라이선스 표는 `License inventory` 작업 요약과 `p5-license-inventory` 첨부 파일에 있습니다(14일 보관).
첨부에는 사람이 읽는 `licenses.md`와 CycloneDX 형식의 `licenses.cdx.json`이 들어갑니다.

```bash
npm run licenses:report
gitleaks git --no-banner --redact --log-opts="--all --diff-merges=first-parent" .
```

목록은 설치된 패키지의 `package.json` 선언을 기준으로 하며, `WITH`·`AND`·`OR` 조건을 보존합니다.
`UNKNOWN`은 검사를 실패시키고, 복합 조건과 기본 목록 밖의 허가 조건은 `사람 확인 필요`로 표시합니다.
목록 생성은 사용 승인이 아니며 원문·배포 조건은 사람이 확인합니다.
운영체제별 선택 의존성 때문에 로컬과 Linux CI의 패키지 수는 다를 수 있습니다.
생성된 `artifacts/` 파일은 커밋하지 않습니다.

## Credits / Licenses

쓴 라이브러리와 데이터의 출처, 허가 조건은 [docs/THIRD_PARTY.md](docs/THIRD_PARTY.md)에 모읍니다.
