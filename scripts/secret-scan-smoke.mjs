import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, writeFileSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const scanner = resolve(process.argv[2]);
const cwd = mkdtempSync(join(tmpdir(), 'gonggo-gitleaks-probe-'));
function git(...args) {
  const result = spawnSync('git', ['-c', `core.hooksPath=${join(cwd, 'no-hooks')}`, ...args], {
    cwd, encoding: 'utf8', windowsHide: true,
  });
  assert.equal(result.status, 0, 'synthetic test repository operation failed');
}
function scan() {
  return spawnSync(scanner, ['git', '--no-banner', '--redact',
    '--log-opts=--all --diff-merges=first-parent', '.'], {
    cwd, encoding: 'utf8', windowsHide: true,
  }).status;
}
function secret() {
  // Generated fake data, never a working credential or a committed test token.
  return `github_token = "${'gh' + 'p_'}${randomBytes(18).toString('hex')}"\n`;
}
git('init', '-q', '--initial-branch=main');
git('config', 'user.name', 'CI Test');
git('config', 'user.email', 'ci@example.invalid');
git('config', 'commit.gpgsign', 'false');
writeFileSync(join(cwd, 'README.md'), 'Synthetic scanner fixture.\n');
git('add', '.');
git('commit', '-qm', 'clean fixture');
assert.equal(scan(), 0, 'clean history must pass');
git('checkout', '-qb', 'topic');
writeFileSync(join(cwd, 'topic.txt'), 'topic\n');
git('add', '.');
git('commit', '-qm', 'topic fixture');
git('checkout', '-q', 'main');
git('merge', '--no-ff', '--no-commit', 'topic');
writeFileSync(join(cwd, 'merge-only.txt'), secret());
git('add', '.');
git('commit', '-qm', 'merge-only synthetic credential');
unlinkSync(join(cwd, 'merge-only.txt'));
git('add', '-u');
git('commit', '-qm', 'remove synthetic credential');
assert.equal(scan(), 1, 'a deleted token introduced only in a merge commit must be detected');
console.log('Secret scanner regression passed: clean history and deleted merge-only fake token.');
