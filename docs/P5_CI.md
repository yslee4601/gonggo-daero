# P5: PR마다 자동 검사

`.github/workflows/p5-checks.yml`이 모든 PR의 생성·커밋 추가·다시 열기에 실행된다.
main에 합친 뒤에도 다시 돌며 Actions 화면에서 수동 실행할 수도 있다.
각 검사는 독립된 GitHub 제공 Linux 러너에서 실행한다. 개인 러너나 별도 비밀값 설정은 없다.

| 검사 이름 | 확인하는 것 | 실패할 때 |
|---|---|---|
| Tests | `.nvmrc`의 Node 26으로 `npm ci`, 테스트, 린트, 타입 검사 | 실패한 명령과 테스트를 작업 로그에서 확인 |
| Secret scan | Gitleaks 8.30.1 기본 규칙으로 가져온 전체 커밋 이력 검사 | 탐지 내용은 가려서 표시하며 실패로 끝남 |
| License inventory | 설치한 직접·하위 의존성과 개발 도구의 이름·버전·허가 조건·출처 | 목록 생성 오류나 허가 조건 정보 누락은 실패로 끝남 |

모든 작업의 기본 권한은 `contents: read`이고 체크아웃 인증은 남기지 않는다.
의존성 설치에는 `--ignore-scripts`를 써서 설치 훅을 실행하지 않는다.
작업별 제한 시간과 같은 PR의 이전 실행 취소도 설정했다.
이 변경은 브랜치 보호나 필수 승인 규칙을 바꾸지 않는다.

## 라이브러리 허가 조건 목록 보기

PR의 Checks → License inventory → 작업 요약에 전체 표가 나온다.
Actions 실행 화면의 `p5-license-inventory` 첨부 파일에는 아래 두 파일이 들어간다(14일 보관).

- `licenses.md`: 사람이 읽는 표
- `licenses.cdx.json`: npm이 생성한 CycloneDX 형식 의존성 목록(SBOM)

npm 내장 `sbom` 명령을 사용하므로 목록 생성용 라이브러리를 새로 추가하지 않는다.
개발 도구와 설치된 하위 의존성까지 포함하며, 운영체제가 달라 설치되지 않은 선택 의존성은 제외된다.
CI 결과는 Linux 설치 기준이고 로컬 Windows 결과와 패키지 수가 다를 수 있다.

라이선스 선언이 없으면 `UNKNOWN`으로 표시하고 검사도 실패한다. 기본 목록 밖의 허가 조건이나
`AND`·`OR` 등이 든 복합 표현식은 그대로 보존하고 `사람 확인 필요`로 표시한다.
이 경우 목록 생성은 통과해도 원문과 배포 조건은 사람이 확인해야 한다. 사용 허가를 자동 승인하지 않는다.
현재 의존성에도 LGPL이 포함된 복합 조건, MPL-2.0, CC-BY-4.0처럼 확인 표시가 붙는 항목이 있다.
`docs/THIRD_PARTY.md`의 직접 의존성 기록과 함께 제출 자료에 반영한다.

## 로컬에서 같은 검사 실행

```text
npm ci --ignore-scripts --include=dev --include=optional
npm test
npm run lint
npm run typecheck
npm run licenses:report
gitleaks git --no-banner --redact --log-opts="--all" .
```

목록은 `artifacts/`에 저장되며 커밋하지 않는다. 비밀값 검사는 잠금 파일이나 문서도 포함한
커밋 이력을 검사한다. 이미 커밋한 비밀값은 파일만 지워도 이력에 남는다.
실제 비밀값이 탐지되면 먼저 해당 값을 폐기·교체하고 사람이 후속 조치를 결정한다.
자동 제외 목록이나 기존 탐지 결과를 무시하는 기준 파일은 추가하지 않았다.

Codex Astra 리뷰(PR #6)와 CodeRabbit 설정(PR #5)은 별도 작업이다.
이 P5 검사에는 AI 모델을 호출하는 단계가 없다.
