function formatFindings(findings, changed, head) {
  const parts = [];
  let omitted = 0;
  for (const finding of findings) {
    if (!finding || typeof finding.title !== 'string' || typeof finding.body !== 'string' ||
        ![0, 1, 2, 3].includes(finding.priority)) {
      throw new Error('The reviewer returned an invalid finding format.');
    }
    const file = typeof finding.path === 'string'
      ? finding.path.replaceAll('\\', '/').replace(/^(\.\/)+/, '') : '';
    if (!changed.has(file) || !Number.isSafeInteger(finding.line) || finding.line < 1) {
      omitted++;
      continue;
    }
    const url = `https://github.com/yslee4601/gonggo-daero/blob/${head}/` +
      file.split('/').map(encodeURIComponent).join('/') + `#L${finding.line}`;
    parts.push(`### [P${finding.priority}] ${finding.title}\n\n${finding.body}\n\n[코드 위치](${url})`);
  }
  return { parts, omitted };
}

module.exports = { formatFindings };
