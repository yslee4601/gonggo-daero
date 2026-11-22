# 공고대로

채용공고 한 건과 조건 하나를 받으면, 공고 문장을 공식 자료와 대조해 네 가지 중 하나로 판정하고 근거와 부스 질문을 보여 주는 웹 서비스입니다.

2026 대한민국 청년 CAREER FAIR AI 해커톤에 내는 프로젝트입니다 (팀 대조군).

공개 주소: https://gonggo-daero.vercel.app

## 무엇이 다른가

- **AI는 읽기만 하고, 판정은 코드가 합니다.** AI(Claude Haiku 5.5)는 공고에서 조건과 관련된 문장을 원문 그대로 뽑습니다. 그 문장이 공고에 글자 그대로 있는지 검사하고 네 가지 가운데 하나로 판정하는 것은 코드입니다. 판정 이유와 부스 질문도 코드가 만듭니다.
- **사람이 확인한 공식 자료와 대조합니다.** 회사 주소(사업보고서, ALIO 공시, 회사 공식 홈페이지)와 최저임금 고시 값을 출처·기준일과 함께 보여 줍니다. 지금은 박람회 참가기업 6곳의 주소와 2026·2027년 최저임금이 들어 있습니다.
- **모르면 모른다고 답합니다.** 근거가 없으면 ④(공개 근거 부족)로 두고, 부스에서 물을 질문으로 바꿉니다. 회사에 점수를 매기지 않고, 재무 상태나 체불 위험은 판단하지 않습니다.

잰 숫자:

| 무엇 | 결과 | 기록 |
|---|---|---|
| 실제 공고 30건 × 조건 4개 | 처음 116/120, 고친 뒤 120/120. 같은 코드로 다시 돌려 119/120이 나온 적도 있음(AI가 문장을 빠뜨림) | [eval/q1](eval/q1/README.md) |
| 범용 AI에 판정까지 맡기는 방식과 견주기 | 같은 모델(Haiku 5.5)에 맡기면 105~109/120이고 다시 물으면 14건이 바뀜. 큰 모델(Sonnet 5.5)은 119/120이지만 값이 22배. 공고 안의 엇갈림만 찾는 일은 큰 범용 모델도 잘함 | [eval/x1](eval/x1/README.md) |
| 판정 한 번의 값과 시간 | 0.0006달러, 평균 3.6초 | [eval/x3](eval/x3/README.md) |

신입 지원 여부와 고용형태의 ①은 공고에 그렇게 적혀 있다는 뜻입니다(표기가 여러 곳이면 서로 맞는다는 뜻). 공식 자료로 확인했다는 뜻이 아닙니다. 공식 자료와 대조하는 것은 근무지와 보수(최저임금)입니다.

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

쓰는 환경변수는 두 개입니다.

| 이름 | 무엇 | 없으면 |
|---|---|---|
| `ANTHROPIC_API_KEY` | Claude API 키. 서버에서만 읽습니다. 콘솔에서 워크스페이스 하나를 골라 만든 키여야 합니다(고르지 않은 키는 요청이 거절됩니다) | 화면은 뜨지만, 판정을 요청하면 "AI가 공고를 읽지 못했습니다"와 함께 ④ 근거 부족이 나옵니다 |
| `AI_MODEL` | 문장을 뽑을 모델 이름 | `claude-haiku-5-5`를 씁니다 |

판정은 `POST /api/judge`가 합니다. 공고 글(`posting`), 두 번째 게시본(`comparison`, 선택), 조건(`condition`)을 JSON으로 보내면 판정(`verdict`)을 돌려줍니다. 화면의 '판정 보기' 단추가 이 주소를 부릅니다.

## 판정 요청 한도 (S1)

앱은 같은 화면에서 진행 중인 판정을 하나만 허용합니다. 입력을 고쳐도 이미 시작한 요청이 끝날 때까지 기다립니다. 서버는 접속 주소별 분당 20건·시간당 200건, 인스턴스 전체 분당 120건을 넘으면 AI 호출 전에 429를 반환합니다. 화면은 `Retry-After`가 지나면 버튼을 다시 엽니다. 공고 내용은 브라우저의 영구 저장소에 쓰지 않습니다.

인스턴스가 여러 개일 때도 입구에서 제한하려면 프로젝트 소유자가 Vercel의 **Firewall → Configure → New Rule**에서 요청 경로 `/api/judge`, 메서드 `POST`, 동작 **Rate Limit**, IP별 60초당 20회, 초과 시 429로 설정하고 적용할 환경과 기존 규칙을 확인한 뒤 게시합니다. 방화벽 이벤트에서 해당 규칙의 차단을 확인합니다. 앱의 시간당·전체 한도는 계속 인스턴스 단위입니다. 월 비용은 공급자 크레딧 및 자동충전 설정에서도 확인하세요. [Vercel 공식 설정 안내](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting)

## PR 자동 검사 (P5)

PR의 Checks에서 `Tests`, `Secret scan`, `License inventory`를 확인합니다.
테스트·린트·타입 검사·회사 자료 점검·배포용 빌드, 병합 커밋을 포함한 전체 이력의 비밀값 검사,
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
기계가 읽는 SPDX 표현식을 새로 구성하는 범위는 기본 목록의 확인된 식별자 대안으로 제한합니다.
그 밖의 표현식·예외·사용자 정의 허가 조건은 원문과 선택 관계를 `license.name`에 보존하고 사람이 확인합니다.
운영체제별 선택 의존성 때문에 로컬과 Linux CI의 패키지 수는 다를 수 있습니다.
생성된 `artifacts/` 파일은 커밋하지 않습니다.

비밀값이 탐지되면 먼저 해당 키를 폐기·교체합니다. 파일에서 지워도 과거 커밋 검사는 계속 실패하므로,
커밋 기록을 지우거나 force push로 이력을 다시 쓰지 않습니다.
사람이 폐기를 확인한 뒤에만 해당 탐지의 정확한 fingerprint를 `.gitleaksignore`에 한 줄씩 적고,
그 예외의 이유와 폐기 확인 사실을 PR에 기록합니다. 키 값이나 넓은 제외 패턴은 적지 않습니다.
fingerprint는 아래처럼 값을 가린 보고서에서 확인할 수 있습니다. 보고서도 커밋하지 않습니다.

```bash
mkdir -p artifacts
gitleaks git --no-banner --redact --log-opts="--all --diff-merges=first-parent" \
  --report-format=json --report-path=artifacts/gitleaks.json .
```

## Credits / Licenses

쓴 라이브러리와 데이터의 출처, 허가 조건은 [docs/THIRD_PARTY.md](docs/THIRD_PARTY.md)에 모읍니다.
