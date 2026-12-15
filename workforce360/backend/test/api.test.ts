// Checks that need no database: the API must refuse these before reading any data.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';

let server: Server;
let base: string;

before(async () => {
  const { app } = await import('../src/app.js');
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api`;
});
after(() => server.close());

for (const path of ['users', 'teams', 'shifts', 'attendance', 'leaves', 'notifications', 'instructions', 'dashboard', 'notices', 'work/register', 'attendance/roster', 'reports/summary']) {
  test(`${path} needs a signed-in user`, async () => {
    assert.equal((await fetch(`${base}/${path}`)).status, 401);
  });
}
test('a forged token is rejected', async () => {
  const res = await fetch(`${base}/users`, { headers: { cookie: 'wf_token=eyJhbGciOiJub25lIn0.eyJzdWIiOiJ4In0.' } });
  assert.equal(res.status, 401);
});
test('there is no public sign-up', async () => {
  for (const path of ['auth/register', 'auth/signup']) {
    assert.equal((await fetch(`${base}/${path}`, { method: 'POST' })).status, 404);
  }
});
test('login refuses a query object in place of an email', async () => {
  const res = await fetch(`${base}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: { $ne: null }, password: 'x' }),
  });
  assert.equal(res.status, 400);
});
