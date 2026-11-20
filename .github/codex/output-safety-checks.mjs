import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assertNoLoginSecrets } from './output-safety.cjs';

const initial = { tokens: { access_token: 'a'.repeat(40), refresh_token: 'r'.repeat(40), id_token: 'i'.repeat(40) } };
const refreshed = { tokens: { access_token: 'b'.repeat(40), refresh_token: 's'.repeat(40), id_token: 'j'.repeat(40) } };
test('ordinary findings can be published', () => {
  assert.doesNotThrow(() => assertNoLoginSecrets('A real bug at src/example.ts', [initial, refreshed]));
});
for (const [name, snapshot] of [['initial', initial], ['refreshed', refreshed]]) {
  for (const [field, secret] of Object.entries(snapshot.tokens)) {
    test(`${name} ${field} is blocked without echoing the value`, () => {
      assert.throws(() => assertNoLoginSecrets(`Finding: ${secret}`, [initial, refreshed]), error => {
        assert.equal(error.message, 'Review output contained login credentials; it was not posted.');
        assert.equal(error.message.includes(secret), false);
        return true;
      });
    });
  }
}
test('empty optional token fields do not reject all reviews', () => {
  assert.doesNotThrow(() => assertNoLoginSecrets('Safe output', [{ tokens: { id_token: '' } }]));
});
