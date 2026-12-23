import { test } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import { DUMMY_PASSWORD_HASH, hashPassword, isLegacyHash, verifyPassword } from '../src/utils/password.js';

test('new passwords use scrypt and verify correctly', async () => {
  const hash = await hashPassword('CorrectHorse1');
  assert.ok(hash.startsWith('scrypt$32768$8$1$'));
  assert.equal(isLegacyHash(hash), false);
  assert.equal(await verifyPassword('CorrectHorse1', hash), true);
  assert.equal(await verifyPassword('CorrectHorse2', hash), false);
});

test('password hashes are salted (same password gives a different hash)', async () => {
  const [a, b] = await Promise.all([hashPassword('SamePassword1'), hashPassword('SamePassword1')]);
  assert.notEqual(a, b);
  assert.equal(await verifyPassword('SamePassword1', a), true);
  assert.equal(await verifyPassword('SamePassword1', b), true);
});

test('legacy bcrypt hashes still verify and are detected for upgrade', async () => {
  const legacy = bcrypt.hashSync('LegacyPass1', 4);
  assert.equal(isLegacyHash(legacy), true);
  assert.equal(await verifyPassword('LegacyPass1', legacy), true);
  assert.equal(await verifyPassword('wrong-password', legacy), false);
});

test('the timing-equalising dummy hash verifies nothing', async () => {
  assert.equal(isLegacyHash(DUMMY_PASSWORD_HASH), false);
  assert.equal(await verifyPassword('not-a-real-password', DUMMY_PASSWORD_HASH), false);
  assert.equal(await verifyPassword('', DUMMY_PASSWORD_HASH), false);
});

test('malformed stored hashes fail closed instead of throwing', async () => {
  for (const bad of ['', 'garbage', 'scrypt$1$2$3', 'scrypt$x$8$1$c2FsdA$a2V5', 'scrypt$99999999$8$1$c2FsdA$a2V5']) {
    assert.equal(await verifyPassword('anything', bad), false);
  }
});
