# Codex Astra 자동 리뷰 (P5)

## 동작과 현재 상태

PR이 열리거나 새 커밋이 올라오면 GPT-6.2 Astra, 추론 `high`로 검토한다.
PR에 `@codex review`만 적으면 다시 검토한다. Actions 화면의 수동 실행도 가능하다.
결과는 검토한 커밋에 GitHub 리뷰로 남는다. 합치기는 사람이 한다.

OpenAI API 키는 사용하지 않는다. 전용 러너에서 `codex login`으로 로그인한
**현준의 ChatGPT/Codex 구독 사용량**을 쓴다. 구독 한도가 끝나면 검토가 실패하며
API 인증으로 바꾸지 않는다. GitHub에서 쓰는 실행 환경 비용은 별개다.

초기에는 꺼져 있다. 아래 외부 접근 정책·러너·로그인을 확인하고 저장소 변수 `CODEX_ASTRA_ENABLED`를
`true`로 설정해야 돈다. 이 PR만 합쳤다고 리뷰가 활성화되지는 않는다.

기본 Codex GitHub 앱 없이도 자동 리뷰와 댓글 호출을 모두 처리한다.
이 CI와 기본 Codex 자동 리뷰를 함께 켜면 별도 리뷰가 중복으로 실행될 수 있다.

## 소유자가 한 번 해야 할 일

현재 작업 계정 `HyunJuneKang`의 권한은 WRITE다. 러너 등록에는 저장소 관리자가 필요하다.

**등록 전에 필요한 별도 보안 조건:** PR에서 워크플로 정의를 바꿀 수 있는 작성자는
읽기 전용 검토 단계를 지우고 같은 러너에서 다른 명령을 실행할 수 있다.
기본 브랜치의 스크립트를 읽는 것과 `CODEX_ASTRA_ENABLED` 변수는 이 경로를 차단하지 않는다.
따라서 저장소 전용이라는 이유만으로 계정 인증이 저장된 러너를 바로 등록하지 않는다.
러너 접근을 승인된 워크플로와 보호된 ref로 제한하는 외부 정책이나, 저장소가 작성한 작업에
인증 파일을 노출하지 않는 별도 실행 서비스가 먼저 필요하다. 현재 그 조건은 확인되지 않았으며,
정책을 별도로 구성·검증하기 전까지 `CODEX_ASTRA_ENABLED=false`를 유지한다.

1. 위 접근 제한이 러너 외부에서 실제로 강제되는 것을 관리자가 확인한 뒤에만
   전용 Windows x64 러너를 연결한다. 라벨에 `gonggo-codex`를 추가한다.
2. 러너는 이 저장소에만 연결하고 현준의 전용 Windows 사용자로 실행한다.
   다른 프로젝트의 작업이나 서비스용 키를 이 실행 환경에 넣지 않는다.
3. 현준이 아래 로그인을 끝내고, 러너가 온라인인 것을 확인한다.
4. 이 PR을 합친다. [저장소 변수](https://github.com/yslee4601/gonggo-daero/settings/variables/actions)에
   `CODEX_ASTRA_ENABLED=true`를 넣는다. 기본 브랜치의 스크립트를 쓰므로 합치기가 먼저다.
5. Actions의 `Codex Astra review`에서 열린 PR 번호로 수동 실행한다.
   리뷰가 게시되는지 확인한 뒤 새 커밋과 `@codex review`도 각각 확인한다.

## 현준이 러너에서 할 일

러너가 실행될 같은 Windows 사용자로 로그인한다. Node.js 24 이상, Git, PowerShell 7,
`codex.exe`가 필요하다. 기존 Codex 앱이 설치한 CLI를 쓸 수 있다.

러너 폴더 밖에 전용 로그인 폴더를 만들고 PowerShell에서 실행한다.
아래 경로는 예시이며 소스 저장소 안에 만들지 않는다.

```powershell
$env:CODEX_HOME = 'C:\codex-runner\gonggo-daero-auth'
New-Item -ItemType Directory -Path $env:CODEX_HOME -Force
Set-Content -LiteralPath "$env:CODEX_HOME\config.toml" -Value 'cli_auth_credentials_store = "file"'
codex login
codex login status
(Get-Command codex.exe).Source
```

`codex login`은 현준이 자기 ChatGPT 계정으로 직접 완료한다. 기존 앱의 인증 파일을
복사하지 않는다. 이 전용 로그인을 다른 PC나 병렬 작업과 공유하지 않는다.

활성화 전에 같은 사용자·전용 로그인에서 Astra와 읽기 전용 샌드박스가 동작하는지 확인한다.
CLI의 Windows 샌드박스 초기 설정이 필요하면 먼저 완료한다. 이 확인도 구독 사용량을 쓴다.

```powershell
codex exec --model gpt-6.2-astra --sandbox read-only --ignore-user-config --ephemeral -c 'model_reasoning_effort="high"' 'Reply with OK only.'
```

러너 루트의 `.env`에 다음 두 항목을 넣고 러너를 다시 시작한다.
`CODEX_REVIEW_BIN`에는 위에서 확인한 실제 실행 파일 경로를 적는다.

```text
CODEX_HOME=C:\codex-runner\gonggo-daero-auth
CODEX_REVIEW_BIN=C:\실제로 확인한 경로\codex.exe
```

인증 파일은 저장소·GitHub 시크릿·채팅·로그에 올리지 않는다. Codex가 전용 폴더에서
로그인을 갱신하고 다음 실행이 그 파일을 그대로 쓴다. CLI 경로가 업데이트로 바뀌면
러너의 `CODEX_REVIEW_BIN`도 다시 맞춘다. 러너를 꺼 두면 검토가 대기한다.

## 실행 범위와 제출 전 조치

- 현재 비공개 상태를 API로 확인하고, 같은 저장소에서 온 PR만 검토한다.
- PR 작성자와 호출자 모두 현재 쓰기 권한이 있어야 한다.
- 검토 프로세스에는 GitHub 토큰이나 API 키를 환경변수로 넘기지 않는다.
- 기본 브랜치의 실행 스크립트를 쓰고 PR의 빌드·테스트·MCP·훅은 실행하지 않는다.
- 모델은 읽기 전용으로 코드를 검토한다. 자동 수정·자동 합치기는 하지 않는다.
- 실행 전과 게시 전에 base·head SHA를 모두 대조한다. 대상 브랜치 변경이나 새 커밋으로
  검토 대상이 달라지면 실행·게시하지 않는다. 다음 요청에서 바뀐 커밋 쌍을 검토한다.
- 계정 로그인 갱신이 겹치지 않도록 저장소 전체에서 한 번에 한 실행만 진행한다.
  GitHub 동시 실행 정책상 대기 요청이 새 요청으로 대체될 수 있으며 마지막 요청이 남는다.

이 저장소는 제출 때 공개한다(AGENTS.md 6번). **공개하기 전에**
`CODEX_ASTRA_ENABLED`를 `false`로 바꾸고 대기·진행 중인 검토를 취소한 다음,
전용 러너를 중지·등록 해제하고 전용 Codex 로그인을 로그아웃한다.
공개 전환 뒤에는 이 구독 인증 CI를 쓰지 않는다. 기본 GitHub 리뷰 연동을 사용하거나
별도로 합의한 API 방식으로 전환한다. 이 변경안은 API 키나 별도 결제를 설정하지 않는다.

## 확인 명령

```text
node --test .github/codex/request-checks.mjs
node --check .github/codex/run-review.mjs
npm test
```

러너 등록과 활성화 후의 실제 리뷰 게시 검증은 아직 필요하다.
공식 근거: [ChatGPT 계정으로 CI/CD 실행](https://learn.chatgpt.com/docs/auth/ci-cd-auth),
[Codex 비대화형 실행](https://learn.chatgpt.com/docs/non-interactive-mode).
