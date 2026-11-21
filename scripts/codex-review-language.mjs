import { appendFileSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export function hasEnglishFinding(body) {
  // 코드, 우선순위 배지, 앱의 고정 안내는 리뷰 작성자가 고른 언어가 아니다.
  let fence = "";
  for (const line of body.replace(/<!--[\s\S]*?-->/g, "").split(/\r?\n/)) {
    const delimiter = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      if (delimiter?.[1].startsWith(fence) && !delimiter[2].trim()) fence = "";
      continue;
    }
    if (/^(?: {0,3}>| {4}|\t)/.test(line)) continue;
    if (delimiter && !(delimiter[1][0] === "`" && delimiter[2].includes("`"))) {
      fence = delimiter[1];
      continue;
    }
    if (/^\s*(?:Useful\? React with|AGENTS\.md reference:)/.test(line)) break;
    const prose = line.replace(/(`+)(?!`)(.+?)\1(?!`)|!\[[^\]]*\]\([^)]*\)|<\/?[^>]+>|https?:\/\/\S+/g, "");
    const words = prose.match(/\b[a-zA-Z]{2,}\b/g) ?? [];
    if (words.length >= 2 && !/\p{Script=Hangul}/u.test(prose)) return true;
  }
  return false;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
  appendFileSync(process.env.GITHUB_OUTPUT, "retry=" + hasEnglishFinding(event.comment.body) + "\n");
}
