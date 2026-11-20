import { describe, expect, it } from "vitest";
import { createRateLimiter } from "./rate-limit";

const MINUTE = 60_000;

describe("요청 횟수 제한", () => {
  it("한도 안에서는 허용한다", () => {
    const limiter = createRateLimiter([{ limit: 3, windowMs: MINUTE }]);

    expect([0, 1, 2].map((t) => limiter.allow("가", t))).toEqual([true, true, true]);
  });

  it("정해진 시간 안에 한도를 넘으면 막는다", () => {
    const limiter = createRateLimiter([{ limit: 3, windowMs: MINUTE }]);
    for (const t of [0, 1, 2]) limiter.allow("가", t);

    expect(limiter.allow("가", 3)).toBe(false);
  });

  it("시간이 지나면 다시 허용한다", () => {
    const limiter = createRateLimiter([{ limit: 3, windowMs: MINUTE }]);
    for (const t of [0, 1, 2]) limiter.allow("가", t);

    expect(limiter.allow("가", MINUTE - 1)).toBe(false);
    expect(limiter.allow("가", MINUTE)).toBe(true);
  });

  it("막힌 요청은 횟수로 세지 않는다", () => {
    const limiter = createRateLimiter([{ limit: 2, windowMs: MINUTE }]);
    limiter.allow("가", 0);
    limiter.allow("가", 10);
    // 막힌 동안 계속 눌러도 막힌 시간이 늘어나지 않는다.
    for (const t of [20, 30, 40, 50]) expect(limiter.allow("가", t)).toBe(false);

    expect(limiter.allow("가", MINUTE)).toBe(true);
  });

  it("열쇠(접속 주소)마다 따로 센다", () => {
    const limiter = createRateLimiter([{ limit: 1, windowMs: MINUTE }]);

    expect(limiter.allow("가", 0)).toBe(true);
    expect(limiter.allow("나", 0)).toBe(true);
    expect(limiter.allow("가", 1)).toBe(false);
  });

  it("한도를 여러 개 걸면 하나라도 넘을 때 막는다", () => {
    const limiter = createRateLimiter([
      { limit: 2, windowMs: MINUTE },
      { limit: 3, windowMs: 60 * MINUTE },
    ]);

    expect(limiter.allow("가", 0)).toBe(true);
    expect(limiter.allow("가", 1)).toBe(true);
    expect(limiter.allow("가", 2)).toBe(false); // 1분 한도
    expect(limiter.allow("가", 2 * MINUTE)).toBe(true);
    expect(limiter.allow("가", 4 * MINUTE)).toBe(false); // 1시간 한도
    expect(limiter.allow("가", 60 * MINUTE)).toBe(true);
  });

  it("기억하는 열쇠가 한도를 넘으면 가장 오래 안 쓴 것부터 잊는다", () => {
    const limiter = createRateLimiter([{ limit: 1, windowMs: MINUTE }], { maxKeys: 2 });
    limiter.allow("가", 0);
    limiter.allow("나", 1);
    limiter.allow("다", 2); // '가'를 잊는다

    expect(limiter.allow("가", 3)).toBe(true);
    expect(limiter.allow("다", 4)).toBe(false);
  });
});

describe("요청 횟수 제한 — 기다릴 시간", () => {
  it("받을 수 있으면 기다릴 시간은 0이다", () => {
    const limiter = createRateLimiter([{ limit: 2, windowMs: MINUTE }]);
    limiter.record("가", 0);

    expect(limiter.waitMs("가", 10)).toBe(0);
  });

  it("물어보기만 해서는 횟수가 늘지 않는다", () => {
    const limiter = createRateLimiter([{ limit: 1, windowMs: MINUTE }]);
    for (let i = 0; i < 5; i += 1) limiter.waitMs("가", i);

    expect(limiter.allow("가", 10)).toBe(true);
  });

  it("한도에 걸리면 가장 오래된 요청이 빠질 때까지 남은 시간을 알려 준다", () => {
    const limiter = createRateLimiter([{ limit: 2, windowMs: MINUTE }]);
    limiter.record("가", 1_000);
    limiter.record("가", 5_000);

    // 1초에 받은 요청이 1분 뒤(61초)에 빠져야 다시 받을 수 있다.
    expect(limiter.waitMs("가", 10_000)).toBe(51_000);
  });

  it("한도가 여러 개면 가장 오래 기다려야 하는 쪽을 알려 준다", () => {
    const limiter = createRateLimiter([
      { limit: 2, windowMs: MINUTE },
      { limit: 3, windowMs: 60 * MINUTE },
    ]);
    for (const t of [0, 1_000, 2 * MINUTE]) limiter.record("가", t);

    // 1분 한도는 풀렸지만, 1시간 한도는 0초에 받은 요청이 빠지는 60분까지 걸려 있다.
    expect(limiter.waitMs("가", 4 * MINUTE)).toBe(56 * MINUTE);
  });
});
