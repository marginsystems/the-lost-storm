import assert from 'node:assert/strict';
import { test } from 'node:test';
import { VAULT_MOTION, vaultHeat, vaultPose, type VaultPose } from './vault-motion.ts';

const STEPS: number = Math.round(VAULT_MOTION.seconds * 60);
const STEP_LIMIT: number = 0.1;

void test('a sealed vault stands still and an open one lies flush with its lock on the flagstones', (): void => {
  const shut: VaultPose = vaultPose(0);
  assert.equal(shut.sink, 0);
  assert.equal(shut.lock.y, VAULT_MOTION.rest.y);
  const open: VaultPose = vaultPose(1);
  assert.equal(open.sink, VAULT_MOTION.sink);
  assert.equal(open.bonds, VAULT_MOTION.bondsDrop);
  assert.ok(Math.abs(open.lock.y - VAULT_MOTION.fallen.y) < 1e-9);
});

void test('no part of the opening jumps between two frames', (): void => {
  let last: VaultPose = vaultPose(0);
  for (let step: number = 1; step <= STEPS; step += 1) {
    const next: VaultPose = vaultPose(step / STEPS);
    for (const moved of [next.sink - last.sink, next.bonds - last.bonds, next.slide - last.slide, next.lock.x - last.lock.x, next.lock.y - last.lock.y, next.lock.z - last.lock.z]) assert.ok(Math.abs(moved) < STEP_LIMIT);
    last = next;
  }
});

void test('the fire pulses while sealed and dies once the vault is down', (): void => {
  assert.notEqual(vaultHeat(0, 0), vaultHeat(0, 0.4));
  assert.ok(Math.abs(vaultHeat(1, 0.4) - VAULT_MOTION.pulse.spent) < 1e-9);
});
