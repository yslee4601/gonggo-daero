import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveRequest, isSameSnapshot } from './request.cjs';

function fixture({ event = 'pull_request', privateRepo = true, headRepo,
  permission = 'write', state = 'open', draft = false, body = '@codex review', inputs, baseRef = 'main' } = {}) {
  const repo = { full_name: 'yslee4601/gonggo-daero', private: privateRepo };
  const context = {
    repo: { owner: 'yslee4601', repo: 'gonggo-daero' }, actor: 'HyunJuneKang', eventName: event,
    payload: {
      pull_request: { number: 4 }, issue: { number: 4, pull_request: {} },
      comment: { body, user: { login: 'HyunJuneKang' } }, inputs,
    },
  };
  const checkedUsers = [];
  const github = { rest: {
    repos: {
      get: async () => ({ data: repo }),
      getCollaboratorPermissionLevel: async ({ username }) => {
        checkedUsers.push(username);
        return { data: { permission: typeof permission === 'function' ? permission(username) : permission } };
      },
    },
    pulls: { get: async () => ({ data: {
      state, draft, user: { login: 'yslee4601' },
      head: { sha: 'a'.repeat(40), repo: { full_name: headRepo ?? repo.full_name } },
      base: { sha: 'b'.repeat(40), ref: baseRef },
    } }) },
  } };
  return { context, github, checkedUsers };
}

test('internal private PR from current writers can request a review', async () => {
  const f = fixture();
  assert.deepEqual(await resolveRequest(f), {
    number: '4', head: 'a'.repeat(40), base: 'b'.repeat(40), base_ref: 'main',
  });
  assert.ok(f.checkedUsers.includes('yslee4601'));
  assert.ok(f.checkedUsers.includes('HyunJuneKang'));
});
test('an exact @codex review comment can request another review', async () => {
  assert.ok(await resolveRequest(fixture({ event: 'issue_comment' })));
});
test('mention embedded in arbitrary text does not consume quota', async () => {
  assert.equal(await resolveRequest(fixture({ event: 'issue_comment', body: 'example: @codex review' })), null);
});
test('ordinary issue comments cannot start a PR review', async () => {
  const f = fixture({ event: 'issue_comment' });
  delete f.context.payload.issue.pull_request;
  assert.equal(await resolveRequest(f), null);
});
test('public repositories are refused even if a workflow event is stale', async () => {
  assert.equal(await resolveRequest(fixture({ privateRepo: false })), null);
});
test('fork pull requests are refused', async () => {
  assert.equal(await resolveRequest(fixture({ headRepo: 'outsider/gonggo-daero' })), null);
});
test('read-only commenters cannot spend the account allowance', async () => {
  assert.equal(await resolveRequest(fixture({ event: 'issue_comment',
    permission: user => user === 'HyunJuneKang' ? 'read' : 'write' })), null);
});
test('a PR author who lost write access cannot use the runner', async () => {
  assert.equal(await resolveRequest(fixture({
    permission: user => user === 'yslee4601' ? 'read' : 'write' })), null);
});
test('closed PRs and drafts are refused', async () => {
  assert.equal(await resolveRequest(fixture({ state: 'closed' })), null);
  assert.equal(await resolveRequest(fixture({ draft: true })), null);
});
test('manual requests accept a PR number and reject invalid inputs', async () => {
  assert.ok(await resolveRequest(fixture({ event: 'workflow_dispatch', inputs: { pr_number: '4' } })));
  assert.equal(await resolveRequest(fixture({ event: 'workflow_dispatch', inputs: { pr_number: '4;command' } })), null);
});

test('an unchanged base and head remains eligible to execute and publish', async () => {
  const request = await resolveRequest(fixture());
  assert.equal(isSameSnapshot(request, { head: 'a'.repeat(40), base: 'b'.repeat(40), base_ref: 'main' }), true);
});
test('retargeting without a new head invalidates the reviewed diff', async () => {
  const original = await resolveRequest(fixture());
  const retargeted = { ...original, base: 'c'.repeat(40) };
  assert.equal(isSameSnapshot(retargeted, original), false);
});
test('new commits invalidate a review even when the base is unchanged', async () => {
  const original = await resolveRequest(fixture());
  assert.equal(isSameSnapshot({ ...original, head: 'c'.repeat(40) }, original), false);
});
test('missing or invalid snapshots cannot pass the freshness check', () => {
  const original = { head: 'a'.repeat(40), base: 'b'.repeat(40), base_ref: 'main' };
  assert.equal(isSameSnapshot(null, original), false);
  assert.equal(isSameSnapshot(original, undefined), false);
  assert.equal(isSameSnapshot({ head: 'a', base: 'b' }, { head: 'a', base: 'b' }), false);
});

test('retargeting to a different branch with identical SHAs invalidates the snapshot', async () => {
  const main = await resolveRequest(fixture());
  const release = await resolveRequest(fixture({ baseRef: 'release' }));
  assert.equal(main.head, release.head);
  assert.equal(main.base, release.base);
  assert.equal(isSameSnapshot(release, main), false);
});
test('a missing target branch fails closed', async () => {
  assert.equal(await resolveRequest(fixture({ baseRef: '' })), null);
  const original = await resolveRequest(fixture());
  const missing = { ...original, base_ref: undefined };
  assert.equal(isSameSnapshot(missing, original), false);
  assert.equal(isSameSnapshot(original, missing), false);
});
