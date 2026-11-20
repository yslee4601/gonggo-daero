"use client";

import type { CompanyNote, JudgeNotes } from "@/lib/judge-api";
import type { Condition, Verdict } from "@/types";
import { DemoResults } from "./demo-results";

/**
 * 어느 회사의 공식 자료를 찾았는지 알리는 글. 잘못 찾은 회사가 눈에 띄게 한다.
 * '썼어요'라고 적지 않는다. 회사를 찾았어도 공고에 근무지 문장이 없으면 공식 자료와 대조하지 못한다.
 */
function describeCompany(company: CompanyNote): string {
  if (company.status === "matched") {
    return company.by === "chosen"
      ? `고른 회사 '${company.name}'의 공식 자료를 찾았어요.`
      : `공고에 적힌 회사 이름으로 '${company.name}'의 공식 자료를 찾았어요. 다른 회사의 공고라면 이 판정은 맞지 않을 수 있어요.`;
  }
  if (company.status === "ambiguous") {
    return `공고에 회사 이름이 여러 개 보여서(${company.names.join(", ")}) 어느 회사의 공고인지 정하지 못했어요. 그래서 공식 자료와 대조하지 않았어요.`;
  }
  return "자료를 준비한 회사 목록에서 이 공고의 회사를 찾지 못했어요. 그래서 공식 자료와 대조하지 않았어요.";
}

/**
 * 판정과 함께 알릴 글을 만든다.
 * AI가 한 일과 코드가 한 일을 나눠 적고(기준 문서 5장), 가린 연락처와 쓰지 않은 문장 수를 알린다.
 * 근무지 판정이면 어느 회사의 공식 자료와 대조했는지도 적는다 (공식 자료를 쓰는 조건은 지금 근무지뿐이다).
 */
export function describeNotes(notes: JudgeNotes, condition: Condition): string[] {
  // 글이 너무 길면 AI에 보내지 않았다. 알릴 것은 판정 이유에 이미 적혀 있다.
  if (notes.tooLong) return [];

  const lines: string[] = [];
  if (!notes.aiFailed) {
    lines.push(
      "공고에서 문장을 찾는 일은 AI가 했어요. 찾은 문장이 공고에 그대로 있는지 확인하고 판정한 것은 정해진 규칙(코드)이에요.",
    );
    if (condition === "location") lines.push(describeCompany(notes.company));
  }

  const { phone, email, name } = notes.masked;
  const masked = [
    phone > 0 ? `전화번호 ${phone}개` : "",
    email > 0 ? `이메일 ${email}개` : "",
    name > 0 ? `담당자 이름 ${name}개` : "",
  ].filter(Boolean);
  if (masked.length > 0) lines.push(`AI에 보내기 전에 ${masked.join(", ")}를 가렸어요.`);

  if (notes.discarded > 0) {
    lines.push(
      `AI가 찾은 문장 가운데 ${notes.discarded}개는 공고에 그대로 있지 않거나 값이 맞지 않아 쓰지 않았어요.`,
    );
  }
  return lines;
}

/** 실제 공고의 판정 결과. 판정 카드(U2)를 그대로 쓰고, 그 아래에 알릴 글을 붙인다. */
export function JudgeResult({ verdict, notes }: { verdict: Verdict; notes: JudgeNotes }) {
  const lines = describeNotes(notes, verdict.condition);
  return (
    <section className="demo-results" aria-labelledby="result-title">
      <DemoResults verdict={verdict} />
      {lines.length > 0 && (
        <div className="review-note">
          {lines.map((line) => <p key={line}>{line}</p>)}
        </div>
      )}
    </section>
  );
}
