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
  /**
   * 지금 이 열쇠(접속 주소)의 요청을 받을 수 있으면 0, 아니면 다시 받을 수 있을 때까지 남은 시간(ms).
   * 물어보기만 하고 세지 않는다.
   */
  waitMs(key: string, now?: number): number;
  /** 받은 요청 하나를 센다. */
  record(key: string, now?: number): void;
  /** 받을 수 있으면 한 번으로 세고 true. 막은 요청은 세지 않는다. */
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

  /** 이 열쇠의 요청 가운데 아직 어느 한도에든 걸리는 것 (오래된 것부터) */
  const recentOf = (key: string, now: number): number[] =>
    (hits.get(key) ?? []).filter((time) => now - time < longest).sort((a, b) => a - b);

  const waitMs = (key: string, now: number): number => {
    const recent = recentOf(key, now);
    let wait = 0;
    for (const rule of rules) {
      const inWindow = recent.filter((time) => now - time < rule.windowMs);
      if (inWindow.length < rule.limit) continue;
      // 한도 안으로 들어오려면, 넘친 만큼의 오래된 요청이 이 시간 창에서 빠져야 한다.
      const mustExpire = inWindow[inWindow.length - rule.limit];
      wait = Math.max(wait, mustExpire + rule.windowMs - now);
    }
    return wait;
  };

  const record = (key: string, now: number): void => {
    const recent = recentOf(key, now);
    recent.push(now);
    hits.delete(key);
    hits.set(key, recent);
    while (hits.size > maxKeys) {
      const oldest = hits.keys().next().value;
      if (oldest === undefined) break;
      hits.delete(oldest);
    }
  };

  return {
    waitMs: (key, now = Date.now()) => waitMs(key, now),
    record: (key, now = Date.now()) => record(key, now),
    allow(key, now = Date.now()) {
      if (waitMs(key, now) > 0) return false;
      record(key, now);
      return true;
    },
  };
}
