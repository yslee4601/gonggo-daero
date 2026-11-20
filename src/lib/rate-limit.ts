/**
 * 요청 횟수 제한 (서버의 기억 안에서만 센다).
 *
 * 판정 주소는 누구나 부를 수 있고 부를 때마다 AI 요금이 든다. 같은 곳에서 연달아 부르는 것을 막는 1차 방어선이다.
 *
 * 한계: 서버 인스턴스마다 따로 세고, 인스턴스가 새로 뜨면 처음부터 다시 센다.
 * 그래서 요금의 마지막 한도는 이 코드가 아니라 AI 쪽 크레딧 한도다. 플랫폼(Vercel 방화벽)의 제한은 S1에서 더한다.
 */

export interface RateRule {
  /** windowMs 동안 허용하는 횟수 */
  limit: number;
  windowMs: number;
}

export interface RateLimiter {
  /** 이 열쇠(접속 주소)의 요청을 받아도 되는지. 받으면 한 번으로 센다. 막은 요청은 세지 않는다. */
  allow(key: string, now?: number): boolean;
}

/** 기억해 둘 열쇠 수의 한도. 넘으면 가장 오래 안 쓴 것부터 잊는다 (기억이 끝없이 늘지 않게). */
const DEFAULT_MAX_KEYS = 5_000;

export function createRateLimiter(
  rules: readonly RateRule[],
  options: { maxKeys?: number } = {},
): RateLimiter {
  const maxKeys = options.maxKeys ?? DEFAULT_MAX_KEYS;
  const longest = Math.max(0, ...rules.map((rule) => rule.windowMs));
  /** 열쇠마다 받은 요청의 시각. Map은 넣은 순서를 지키므로, 쓸 때마다 다시 넣어 '최근에 쓴 순서'로 둔다. */
  const hits = new Map<string, number[]>();

  return {
    allow(key, now = Date.now()) {
      const recent = (hits.get(key) ?? []).filter((time) => now - time < longest);
      const blocked = rules.some(
        (rule) => recent.filter((time) => now - time < rule.windowMs).length >= rule.limit,
      );
      if (!blocked) recent.push(now);

      hits.delete(key);
      hits.set(key, recent);
      while (hits.size > maxKeys) {
        const oldest = hits.keys().next().value;
        if (oldest === undefined) break;
        hits.delete(oldest);
      }
      return !blocked;
    },
  };
}
