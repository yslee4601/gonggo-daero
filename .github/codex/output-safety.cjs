function assertNoLoginSecrets(text, snapshots) {
  if (typeof text !== 'string') throw new Error('Review output was not text.');
  const secrets = snapshots.flatMap(auth => [
    auth?.tokens?.refresh_token, auth?.tokens?.access_token, auth?.tokens?.id_token,
  ]).filter(value => typeof value === 'string' && value.length > 0);
  if (secrets.some(secret => text.includes(secret))) {
    throw new Error('Review output contained login credentials; it was not posted.');
  }
}

module.exports = { assertNoLoginSecrets };
