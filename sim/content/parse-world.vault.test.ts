import assert from 'node:assert/strict';
import { test } from 'node:test';
import hall from '../../data/zones/hall_of_time.json' with { type: 'json' };
import { zone } from './parse-world.ts';
import type { ZoneDef } from './types.ts';

const read = (props: readonly unknown[]): ZoneDef => zone({ ...hall, props }, 'test');

void test('the puzzle writes the seal flag and the vault reward records a separate discovery', (): void => {
  const seal = { prop: 'cache_jug', x: 2, z: 3, y: 0, rotationDegrees: 0, discovery: { flag: 'puzzle', note: 'Open' } };
  const when = [{ type: 'flag', flag: 'puzzle', is: 'yes', not: false }];
  const prize = { ...seal, x: 7, vault: { form: 'folio', seal: 'puzzle' }, when, discovery: { flag: 'gold', note: 'Found' } };
  assert.equal(read([prize, seal]).props[0]?.vault?.seal, 'puzzle');
  assert.throws((): unknown => read([prize, { ...prize, x: 9 }, seal]), /one vault at most/);
  assert.throws((): ZoneDef => read([prize]), /separate seal/);
  assert.throws((): ZoneDef => read([seal, { ...prize, discovery: seal.discovery }]), /separate seal/);
  assert.throws((): ZoneDef => read([seal, { ...prize, when: [] }]), /seal flag/);
});
