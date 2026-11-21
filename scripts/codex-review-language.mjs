import { appendFileSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export function hasEnglishFinding(body) {
  // 코드, 우선순위 배지, 앱의 고정 안내는 리뷰 작성자가 고른 언어가 아니다.
  const prose = body
    .replace(/~~~[\s\S]*?~~~|```[\s\S]*?```|`[^`\n]+`|<!--[\s\S]*?-->/g, "")
    .split(/^\s*(?:Useful\? React with|AGENTS\.md reference:)/m)[0]
    .replace(/!\[[^\]]*\]\([^)]*\)|<\/?[^>]+>|https?:\/\/\S+/g, "");
  return prose.split(/\n+/).some((line) => {
    const words = line.match(/\b[a-zA-Z]{2,}\b/g) ?? [];
    const korean = line.match(/[가-힣]+/g) ?? [];
    return words.length >= 2 && words.length > korean.length;
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
  appendFileSync(process.env.GITHUB_OUTPUT, "retry=" + hasEnglishFinding(event.comment.body) + "\n");
}
