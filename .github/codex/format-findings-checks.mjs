import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatFindings } from './format-findings.cjs';

const changed = new Set(['src/example.ts']);
const good = { title: 'A bug', body: 'A reproducible consequence', priority: 2, path: 'src/example.ts', line: 4 };
const head = 'a'.repeat(40);
test('one wrong location does not discard valid findings', () => {
  const result = formatFindings([good, { ...good, path: 'unchanged.ts' }], changed, head);
  assert.equal(result.parts.length, 1);
  assert.equal(result.omitted, 1);
});
test('Windows and dot-prefixed paths are normalized', () => {
  const result = formatFindings([{ ...good, path: '.\\src\\example.ts' }], changed, head);
  assert.equal(result.omitted, 0);
  assert.ok(result.parts[0].includes(`/src/example.ts#L4`));
});
test('invalid line positions are omitted rather than invalidating other findings', () => {
  const result = formatFindings([good, { ...good, line: 0 }, { ...good, line: '4' }], changed, head);
  assert.equal(result.parts.length, 1);
  assert.equal(result.omitted, 2);
});
test('malformed finding content still fails closed', () => {
  assert.throws(() => formatFindings([{ ...good, body: {} }], changed, head), /invalid finding format/);
});
