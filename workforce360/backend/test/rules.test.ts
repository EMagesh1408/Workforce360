import { test } from 'node:test';
import assert from 'node:assert/strict';
import { audienceFilter, markPermission, mayDecideLeave, mayResetPassword, workAccess, type Actor } from '../src/utils/rules.js';

const admin: Actor = { id: 'a', role: 'admin' };
const head: Actor = { id: 'h', role: 'team_head', headTeam: 't1' };
const otherHead: Actor = { id: 'h2', role: 'team_head', headTeam: 't2' };
const emp = { id: 'e', role: 'employee' as const, team: 't1' };

test('only the own team head decides an employee leave', () => {
  assert.equal(mayDecideLeave(head, emp), true);
  assert.equal(mayDecideLeave(otherHead, emp), false);
  assert.equal(mayDecideLeave(admin, emp), false);
  assert.equal(mayDecideLeave({ id: 'e', role: 'employee' }, emp), false);
});
test('a team head leave is decided by an admin, never by themselves', () => {
  const lead = { id: 'h', role: 'team_head' as const, team: 't1' };
  assert.equal(mayDecideLeave(admin, lead), true);
  assert.equal(mayDecideLeave(head, lead), false);
  assert.equal(mayDecideLeave(otherHead, lead), false);
});
test('admin audiences', () => {
  assert.deepEqual(audienceFilter(admin, 'team_heads', {}), { role: 'team_head' });
  assert.deepEqual(audienceFilter(admin, 'employees', {}), { role: 'employee' });
  assert.deepEqual(audienceFilter(admin, 'admins', {}), { role: 'admin' });
  assert.deepEqual(audienceFilter(admin, 'all', {}), {});
  assert.equal(audienceFilter(admin, 'team', {}), null);
  assert.deepEqual(audienceFilter(admin, 'team', { team: 't9' }), { team: 't9' });
});
test('a team head can only reach their own team', () => {
  assert.deepEqual(audienceFilter(head, 'team', { team: 'other' }), { team: 't1' });
  assert.deepEqual(audienceFilter(head, 'person', { person: 'x' }), { _id: 'x', team: 't1' });
  assert.equal(audienceFilter(head, 'all', {}), null);
  assert.equal(audienceFilter(head, 'team_heads', {}), null);
});
test('marking attendance', () => {
  const team = { id: 't1', head: 'h' };
  assert.equal(markPermission(head, team, { headWasPresent: true, daysBack: 0 }).ok, true);
  assert.equal(markPermission(head, team, { headWasPresent: true, daysBack: 8 }).ok, false);
  assert.equal(markPermission(otherHead, team, { headWasPresent: true, daysBack: 0 }).ok, false);
  assert.equal(markPermission(admin, team, { headWasPresent: true, daysBack: 0 }).ok, false);
  assert.equal(markPermission(admin, team, { headWasPresent: false, daysBack: 0 }).ok, true);
  assert.equal(markPermission(admin, { id: 't3', head: null }, { headWasPresent: false, daysBack: 2 }).ok, true);
  assert.equal(markPermission(admin, team, { headWasPresent: false, daysBack: -1 }).ok, false);
});

import { tempPassword } from '../src/utils/credentials.js';
import { password as passwordRule } from '../src/utils/http.js';

test('password reset permissions', () => {
  assert.equal(mayResetPassword(admin, emp), true);
  assert.equal(mayResetPassword(admin, { id: 'a', role: 'admin' }), false); // never your own here
  assert.equal(mayResetPassword(head, emp), true);
  assert.equal(mayResetPassword(otherHead, emp), false);
  assert.equal(mayResetPassword(head, { id: 'x', role: 'admin' }), false);
  assert.equal(mayResetPassword(head, { id: 'x', role: 'team_head', team: 't1' }), false);
  assert.equal(mayResetPassword({ id: 'e', role: 'employee' }, emp), false);
});
test('generated temporary passwords always meet the password rule and differ each time', () => {
  const seen = new Set<string>();
  for (let i = 0; i < 500; i++) {
    const p = tempPassword();
    assert.equal(passwordRule.safeParse(p).success, true, p);
    seen.add(p);
  }
  assert.equal(seen.size, 500);
});
test('work entry access', () => {
  const lead = { id: 'h', role: 'team_head' as const, team: 't1' };
  assert.deepEqual(workAccess(admin, emp), { assign: true, update: true, comment: true });
  assert.deepEqual(workAccess(head, emp), { assign: true, update: true, comment: true });
  assert.deepEqual(workAccess(head, lead), { assign: true, update: true, comment: true });
  assert.deepEqual(workAccess(otherHead, emp), { assign: false, update: false, comment: false });
  assert.deepEqual(workAccess({ id: 'e', role: 'employee' }, emp), { assign: false, update: true, comment: true });
  assert.deepEqual(workAccess({ id: 'z', role: 'employee' }, emp), { assign: false, update: false, comment: false });
  assert.deepEqual(workAccess(admin, { id: 'a2', role: 'admin' }), { assign: false, update: false, comment: false });
});
