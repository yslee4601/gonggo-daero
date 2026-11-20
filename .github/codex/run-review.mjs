import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { assertNoLoginSecrets } from './output-safety.cjs';

const source = fs.realpathSync(process.argv[2]);
const { REVIEW_HEAD: head, REVIEW_BASE: base, CODEX_HOME: codexHome } = process.env;
if (![head, base].every(sha => /^[a-f0-9]{40}$/.test(sha ?? ''))) {
  throw new Error('Verified base and head commit IDs are required.');
}
if (!codexHome || !path.isAbsolute(codexHome)) {
  throw new Error('Set a persistent, dedicated CODEX_HOME on the runner before enabling CI.');
}
const authHome = fs.realpathSync(codexHome);
const codexBin = process.env.CODEX_REVIEW_BIN;
if (!codexBin || !path.isAbsolute(codexBin) || !codexBin.toLowerCase().endsWith('.exe')) {
  throw new Error('Set CODEX_REVIEW_BIN to the trusted codex.exe installed on the runner.');
}
const workspace = fs.realpathSync(process.env.GITHUB_WORKSPACE ?? source);
const relativeAuth = path.relative(workspace, authHome);
if (relativeAuth === '' || (!relativeAuth.startsWith('..' + path.sep) && !path.isAbsolute(relativeAuth))) {
  throw new Error('CODEX_HOME must be outside the repository checkout.');
}
function readAuth() {
  try {
    return JSON.parse(fs.readFileSync(path.join(authHome, 'auth.json'), 'utf8'));
  } catch {
    throw new Error('Cannot verify account authentication; review was not posted.');
  }
}
const auth = readAuth();
if (auth.auth_mode !== 'chatgpt' || !auth.tokens?.refresh_token) {
  throw new Error('Use codex login with your ChatGPT account in the dedicated CODEX_HOME.');
}
if (process.env.OPENAI_API_KEY || process.env.CODEX_API_KEY) {
  throw new Error('API-key authentication is disabled for this subscription workflow.');
}

function git(args) {
  const result = spawnSync('git', ['-c', 'core.hooksPath=NUL', ...args], {
    cwd: source, encoding: 'utf8', windowsHide: true,
  });
  if (result.status !== 0) throw new Error('Failed to inspect the checked-out commits.');
  return result.stdout;
}
if (git(['rev-parse', 'HEAD']).trim() !== head) throw new Error('PR checkout does not match the request.');
const changed = new Set(git(['diff', '--name-only', '-z', `${base}...${head}`]).split('\0').filter(Boolean));

const temp = fs.mkdtempSync(path.join(process.env.RUNNER_TEMP, 'codex-review-'));
const output = path.join(temp, 'findings.json');
const schema = path.join(temp, 'schema.json');
const reviewFile = path.join(temp, 'review.json');
const findingSchema = {
  type: 'object', additionalProperties: false,
  required: ['title', 'body', 'path', 'line', 'priority'],
  properties: {
    title: { type: 'string' }, body: { type: 'string' },
    path: { type: 'string' }, line: { type: 'integer', minimum: 1 },
    priority: { type: 'integer', minimum: 0, maximum: 3 },
  },
};
fs.writeFileSync(schema, JSON.stringify({
  type: 'object', additionalProperties: false, required: ['findings'],
  properties: { findings: { type: 'array', items: findingSchema } },
}));

// Don't give the model GitHub job credentials, runner tokens, or API keys.
const allowedEnvironment = new Set([
  'PATH', 'SYSTEMROOT', 'WINDIR', 'COMSPEC', 'PATHEXT', 'USERPROFILE',
  'HOMEDRIVE', 'HOMEPATH', 'HOME', 'APPDATA', 'LOCALAPPDATA', 'TEMP', 'TMP',
]);
const childEnv = Object.fromEntries(Object.entries(process.env)
  .filter(([name]) => allowedEnvironment.has(name.toUpperCase())));
childEnv.CODEX_HOME = authHome;
const guidance = fs.readFileSync(new URL('./review-prompt.md', import.meta.url), 'utf8');
const prompt = `${guidance}\n\nBase: ${base}\nHead: ${head}\n` +
  `Review the changes in git diff ${base}...${head}. Return the requested JSON.\n`;

try {
  const result = spawnSync(codexBin, [
    'exec', '--model', 'gpt-6.2-astra',
    '-c', 'model_reasoning_effort="high"',
    '-c', 'cli_auth_credentials_store="file"',
    '--sandbox', 'read-only', '--ignore-user-config', '--ephemeral',
    '--output-schema', schema, '--output-last-message', output, '-',
  ], {
    cwd: source, env: childEnv, input: prompt,
    encoding: 'utf8', stdio: ['pipe', 'ignore', 'ignore'],
    timeout: 20 * 60 * 1000, windowsHide: true,
  });
  if (result.error || result.status !== 0) {
    throw new Error(`Astra review failed (exit ${result.status}, ${result.error?.code ?? 'no launch error'}). Check runner login, model access, quota, and sandbox setup.`);
  }
  const snapshots = [auth, readAuth()];
  const raw = fs.readFileSync(output, 'utf8');
  assertNoLoginSecrets(raw, snapshots);
  let findings;
  try {
    findings = JSON.parse(raw).findings;
  } catch {
    throw new Error('The reviewer returned invalid JSON; review was not posted.');
  }
  if (!Array.isArray(findings)) throw new Error('The reviewer returned invalid findings.');
  const parts = findings.map(finding => {
    if (!changed.has(finding.path) || !Number.isSafeInteger(finding.line) || finding.line < 1 ||
        ![0, 1, 2, 3].includes(finding.priority) ||
        typeof finding.title !== 'string' || typeof finding.body !== 'string') {
      throw new Error('The reviewer returned an invalid source location or priority.');
    }
    const url = `https://github.com/yslee4601/gonggo-daero/blob/${head}/` +
      finding.path.split('/').map(encodeURIComponent).join('/') + `#L${finding.line}`;
    return `### [P${finding.priority}] ${finding.title}\n\n${finding.body}\n\n[코드 위치](${url})`;
  });
  const body = `## Codex Astra 리뷰\n\n모델: GPT-6.2 Astra · 추론: high · 인증: ChatGPT 구독\n` +
    `검토 커밋: \`${head}\`\n\n` +
    (parts.length ? parts.join('\n\n') : '이번 검토에서 근거가 명확한 수정 사항을 찾지 못했습니다. 테스트 통과나 사람의 승인을 뜻하지는 않습니다.');
  assertNoLoginSecrets(body, snapshots);
  if (body.length > 60000) throw new Error('Review is too long to post safely.');
  fs.writeFileSync(reviewFile, JSON.stringify({ body }));
  fs.appendFileSync(process.env.GITHUB_OUTPUT, `review_file=${reviewFile}\n`);
} finally {
  for (const file of [output, schema]) fs.rmSync(file, { force: true });
}
