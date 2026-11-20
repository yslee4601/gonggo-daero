"use client";

import type { JudgeNotes } from "@/lib/judge-api";
import type { Verdict } from "@/types";
import { DemoResults } from "./demo-results";

/**
 * 판정과 함께 알릴 글을 만든다.
 * AI가 한 일과 코드가 한 일을 나눠 적고(기준 문서 5장), 가린 연락처와 쓰지 않은 문장 수를 알린다.
 */
export function describeNotes(notes: JudgeNotes): string[] {
  // 글이 너무 길면 AI에 보내지 않았다. 알릴 것은 판정 이유에 이미 적혀 있다.
  if (notes.tooLong) return [];

  const lines: string[] = [];
  if (!notes.aiFailed) {
    lines.push(
      "공고에서 문장을 찾는 일은 AI가 했어요. 찾은 문장이 공고에 그대로 있는지 확인하고 판정한 것은 정해진 규칙(코드)이에요.",
    );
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
  const lines = describeNotes(notes);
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
