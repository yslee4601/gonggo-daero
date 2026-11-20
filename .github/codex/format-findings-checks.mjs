import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatFindings } from './format-findings.cjs';

const changed = new Set(['src/example.ts']);
const good = { title: 'A bug', body: 'A reproducible consequence', priority: 2, path: 'src/example.ts', line: 4 };
const head = 'a'.repeat(40);
test('one wrong location does not discard valid findings', () => {
  const result = formatFindings([good, { ...good, priority: 0, path: 'unchanged.ts' }], changed, head);
  assert.equal(result.parts.length, 2);
  assert.equal(result.unlocated, 1);
  assert.ok(result.parts[1].includes('[P0]'));
  assert.ok(result.parts[1].includes(good.body));
  assert.equal(result.parts[1].includes('[코드 위치]'), false);
});
test('Windows and dot-prefixed paths are normalized', () => {
  const result = formatFindings([{ ...good, path: '.\\src\\example.ts' }], changed, head);
  assert.equal(result.unlocated, 0);
  assert.ok(result.parts[0].includes(`/src/example.ts#L4`));
});
test('invalid line positions preserve the finding without a source link', () => {
  const result = formatFindings([good, { ...good, line: 0 }, { ...good, line: '4' }], changed, head);
  assert.equal(result.parts.length, 3);
  assert.equal(result.unlocated, 2);
  assert.equal(result.parts.slice(1).some(part => part.includes('[코드 위치]')), false);
});
test('malformed finding content still fails closed', () => {
  assert.throws(() => formatFindings([{ ...good, body: {} }], changed, head), /invalid finding format/);
});
