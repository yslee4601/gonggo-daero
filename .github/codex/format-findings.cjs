function formatFindings(findings, changed, head) {
  const parts = [];
  let unlocated = 0;
  for (const finding of findings) {
    if (!finding || typeof finding.title !== 'string' || typeof finding.body !== 'string' ||
        ![0, 1, 2, 3].includes(finding.priority)) {
      throw new Error('The reviewer returned an invalid finding format.');
    }
    const file = typeof finding.path === 'string'
      ? finding.path.replaceAll('\\', '/').replace(/^(\.\/)+/, '') : '';
    if (!changed.has(file) || !Number.isSafeInteger(finding.line) || finding.line < 1) {
      unlocated++;
      parts.push(`### [P${finding.priority}] ${finding.title}\n\n${finding.body}\n\n코드 위치를 확인하지 못한 의견입니다.`);
      continue;
    }
    const url = `https://github.com/yslee4601/gonggo-daero/blob/${head}/` +
      file.split('/').map(encodeURIComponent).join('/') + `#L${finding.line}`;
    parts.push(`### [P${finding.priority}] ${finding.title}\n\n${finding.body}\n\n[코드 위치](${url})`);
  }
  return { parts, unlocated };
}

module.exports = { formatFindings };
