import assert from 'node:assert/strict';
import { test } from 'node:test';
import { approveStep, codeFromQuery } from './approve-step.ts';
import type { ApproveAuth } from './approve-step.ts';

const READY: ApproveAuth = { status: 'ready', signedIn: true, displayName: 'Ada Stormborn' };
const GUEST: ApproveAuth = { status: 'ready', signedIn: false, displayName: 'Wanderer' };
const CODE: string = 'K7QM-3XPD';

void test('the code is read from the link, and a link without a well-formed code has none', (): void => {
  assert.equal(codeFromQuery('?code=K7QM-3XPD'), CODE);
  assert.equal(codeFromQuery('?code=k7qm3xpd'), CODE);
  assert.equal(codeFromQuery('?code=<b>hi</b>'), null);
  assert.equal(codeFromQuery(''), null);
});

void test('a signed-in browser is asked to confirm the code under its own account name', (): void => {
  assert.deepEqual(approveStep(READY, CODE, 'none'), { kind: 'confirm', code: CODE, name: 'Ada Stormborn', busy: false, failed: false });
  assert.deepEqual(approveStep(READY, CODE, 'approving'), { kind: 'confirm', code: CODE, name: 'Ada Stormborn', busy: true, failed: false });
  assert.deepEqual(approveStep(READY, CODE, 'failed'), { kind: 'confirm', code: CODE, name: 'Ada Stormborn', busy: false, failed: true });
});

void test('a guest is asked to sign in first and keeps the code', (): void => {
  assert.deepEqual(approveStep(GUEST, CODE, 'none'), { kind: 'sign-in', code: CODE });
});

void test('loading, offline, a missing code and the end states each have their own step', (): void => {
  assert.deepEqual(approveStep({ ...READY, status: 'loading' }, CODE, 'none'), { kind: 'loading' });
  assert.deepEqual(approveStep({ ...READY, status: 'offline' }, CODE, 'none'), { kind: 'offline' });
  assert.deepEqual(approveStep(READY, null, 'none'), { kind: 'no-code' });
  assert.deepEqual(approveStep(READY, CODE, 'approved'), { kind: 'approved' });
  assert.deepEqual(approveStep(GUEST, CODE, 'expired'), { kind: 'expired' });
});
