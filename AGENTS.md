# 공고대로 — AI 작업 지시문

이 파일은 Codex와 Claude Code가 작업 전에 읽는 규칙입니다. 사람도 같이 지킵니다.

## 먼저 읽을 것

1. `docs/PROJECT_BRIEF.md` — 무엇을 만드는지, 판정 규칙
2. `docs/TASKS.md` — 지금 할 일과 완료 기준

## 한 줄 요약

채용공고 한 건과 조건 하나를 받으면, 공고 문장을 공식 자료와 대조해 네 가지 중 하나로 판정하고, 근거와 부스 질문을 보여 주는 웹 서비스.

- 마감: 2026-11-23(월) 17:00
- 기능 묶기: 2026-11-21(토) 24:00. 그 뒤로는 고치기만 하고 새 기능은 넣지 않는다.

## 꼭 지킬 것

1. **한 번에 작업 하나.** `docs/TASKS.md`의 번호(E1 등) 하나만 잡는다.
2. **main에 직접 올리지 않는다.** 작업마다 가지(브랜치)를 만들고 합치기 요청(PR)을 낸다. 가지 이름은 `작업번호-짧은설명` (예: `e1-entry-rule`).
3. **판정은 코드가 한다.** `src/engine`에는 AI를 부르지 않는 순수 함수만 둔다. 판정 규칙(브리프 4장)을 바꿔야 할 것 같으면 멈추고 사람에게 묻는다.
4. **AI가 뽑은 문장은 공고 원문에 글자 그대로 있어야 한다.** 없으면 버린다. 이 검사는 코드로 한다.
5. **회사 사실을 지어내지 않는다.** 주소·설립일·보수 같은 값을 추측하거나 검색해서 채우지 않는다. `data/companies`에는 사람이 원문을 확인한 값만 들어간다.
6. **비밀값을 쓰지 않는다.** API 키 같은 값은 코드·기록·문서 어디에도 적지 않고 환경변수로만 읽는다. 이 저장소는 제출 때 공개된다.
7. **개인정보를 AI에 보내지 않는다.** 공고 글을 AI에 보내기 전에 전화번호·이메일·담당자 이름을 가린다. 실제 개인정보를 테스트 자료로 쓰지 않는다.
8. **범위 밖 기능을 만들지 않는다.** 브리프 6장의 '만들지 않는 것'을 본다.
9. **새 라이브러리는 조건이 느슨한 것만.** MIT, Apache-2.0 같은 허가 조건만 쓴다. 추가하면 `docs/THIRD_PARTY.md`에 한 줄 적는다.
10. **화면 글은 쉬운 한국어.** AI가 만든 문장에는 "AI가 만든 설명" 표시를 붙인다.

## 작업을 끝냈다고 말하려면

- 테스트가 통과한다 (`npm test`).
- 화면 작업이면 직접 눌러 확인했다. 예소의 가지는 미리보기 주소에서, 현준의 가지는 자기 컴퓨터(`npm run dev`)에서 본다. Vercel 무료 요금제는 계정 주인(예소)의 가지에만 미리보기를 만들기 때문이다.
- PR 설명에 세 가지를 적었다: 무엇을 바꿨나 / 왜 / 어떻게 확인했나.
- `docs/AI_USAGE_LOG.md`에 한 줄을 더했다.

## 폴더와 담당

| 폴더 | 내용 | 주 담당 |
|---|---|---|
| `src/app`, `src/components` | 화면 | 현준 + Codex |
| `src/engine` | 판정 규칙, 계산 (AI 호출 없음) | 예소 + Claude Code |
| `src/lib/ai` | AI 호출, 문장 뽑기, 연락처 가리기 | 예소 + Claude Code |
| `src/lib/company` | 회사 찾기, 같은 이름 구분 | 예소 + Claude Code |
| `data/companies` | 회사 사실 (사람이 확인) | 두 사람 |
| `data/samples` | 예시 공고 (연락처 삭제) | 두 사람 |
| `eval` | 정답지, 실험 결과 | 두 사람 |
| `docs` | 기준 문서, 기록 | 예소 |

남의 폴더를 고쳐야 하면 PR 설명에 이유를 적는다. `src/types.ts`(자료 약속)는 두 사람이 합의한 뒤에만 바꾼다.

## 서로 검토하기

- Claude Code가 쓴 PR은 Codex가 먼저 읽고 의견을 단다. 반대도 같다.
- 합치기는 사람이 한다. 사람은 직접 실행해 보고 세 줄 요약을 남긴다.

## Code Review Rules

### 자동 리뷰 언어 (Korean, ko-KR)

- GitHub에서 자동으로 시작되는 Codex 리뷰와 `@codex review`로 요청한 리뷰 모두 쉬운 한국어로 쓴다. 요약, 각 지적의 제목과 설명, 코드 줄에 다는 의견에 적용한다.
- Write every review finding title, explanation, and summary in Korean (ko-KR), including automatic reviews with no user comment. Keep file paths, identifiers, quoted errors, and severity labels such as `[P2]` verbatim.

## 막히면

추측으로 넘어가지 않는다. PR이나 `docs/TASKS.md`의 '질문·막힌 것' 칸에 적고 멈춘다.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
