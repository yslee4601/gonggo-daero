// Runs on a GitHub-hosted runner, before the account-authenticated runner starts.
async function resolveRequest({ github, context }) {
  const { data: repo } = await github.rest.repos.get(context.repo);
  if (repo.full_name !== 'yslee4601/gonggo-daero' || !repo.private) return null;

  const payload = context.payload;
  let number;
  let commenter;
  if (context.eventName === 'issue_comment') {
    if (!payload.issue?.pull_request ||
        !/^@codex\s+review\s*$/i.test(payload.comment?.body?.trim() ?? '')) return null;
    number = payload.issue.number;
    commenter = payload.comment.user.login;
  } else if (context.eventName === 'pull_request') {
    number = payload.pull_request?.number;
  } else if (context.eventName === 'workflow_dispatch') {
    number = Number(payload.inputs?.pr_number);
  } else {
    return null;
  }
  if (!Number.isSafeInteger(number) || number < 1) return null;
  const { data: pr } = await github.rest.pulls.get({ ...context.repo, pull_number: number });
  if (pr.state !== 'open' || pr.draft || pr.head.repo?.full_name !== repo.full_name) return null;

  // Both the author and requester must currently be trusted repository writers.
  const logins = new Set([pr.user.login, context.actor, commenter,
    process.env.GITHUB_TRIGGERING_ACTOR].filter(Boolean));
  for (const username of logins) {
    try {
      const { data } = await github.rest.repos.getCollaboratorPermissionLevel({
        ...context.repo, username,
      });
      if (!['admin', 'maintain', 'write'].includes(data.permission)) return null;
    } catch (error) {
      if (error.status === 403 || error.status === 404) return null;
      throw error;
    }
  }
  if (![pr.head.sha, pr.base.sha].every(sha => /^[a-f0-9]{40}$/.test(sha))) return null;
  if (typeof pr.base.ref !== 'string' || !pr.base.ref) return null;
  return { number: String(number), head: pr.head.sha, base: pr.base.sha, base_ref: pr.base.ref };
}

function isSameSnapshot(current, expected) {
  return [current?.head, current?.base, expected?.head, expected?.base]
    .every(sha => /^[a-f0-9]{40}$/.test(sha ?? '')) &&
    typeof current.base_ref === 'string' && current.base_ref.length > 0 &&
    current.head === expected.head && current.base === expected.base &&
    current.base_ref === expected.base_ref;
}

module.exports = { resolveRequest, isSameSnapshot };
