import { describe, expect, it } from "vitest";
import { withAnd, withDirection, withObject, withSubject, withTopic } from "./korean";

describe("조사 붙이기", () => {
  it.each([
    ["제목", "제목은"],
    ["지원자격", "지원자격은"],
    ["근무지", "근무지는"],
    ["두 번째 게시본 근무지", "두 번째 게시본 근무지는"],
  ])("%s 뒤에는 받침에 맞춰 은/는을 붙인다", (word, expected) => {
    expect(withTopic(word)).toBe(expected);
  });

  it.each([
    ["신입", "신입으로"],
    ["진천군", "진천군으로"],
    ["화성시", "화성시로"],
    ["본사", "본사로"],
  ])("%s 뒤에는 받침에 맞춰 으로/로를 붙인다", (word, expected) => {
    expect(withDirection(word)).toBe(expected);
  });

  it("ㄹ 받침 뒤에는 '으로'가 아니라 '로'를 붙인다", () => {
    expect(withDirection("서울")).toBe("서울로");
  });

  it("한글로 끝나지 않는 말은 받침이 없는 것으로 본다", () => {
    expect(withTopic("본사 3F")).toBe("본사 3F는");
    expect(withDirection("본사 3F")).toBe("본사 3F로");
  });

  it.each([
    ["정규직·계약직", "정규직·계약직을"],
    ["인턴", "인턴을"],
    ["그 밖의 형태", "그 밖의 형태를"],
    ["정규직·그 밖의 형태", "정규직·그 밖의 형태를"],
  ])("%s 뒤에는 받침에 맞춰 을/를을 붙인다", (word, expected) => {
    expect(withObject(word)).toBe(expected);
  });
});

describe("조사 붙이기 — 과/와, 이/가", () => {
  it.each([
    ["인턴", "인턴과"],
    ["계약직", "계약직과"],
    ["그 밖의 형태", "그 밖의 형태와"],
  ])("%s → %s", (word, expected) => {
    expect(withAnd(word)).toBe(expected);
  });

  it.each([
    ["비정규직", "비정규직이"],
    ["그 밖의 형태", "그 밖의 형태가"],
  ])("%s → %s", (word, expected) => {
    expect(withSubject(word)).toBe(expected);
  });
});
