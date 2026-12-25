import assert from 'node:assert/strict';
import { test } from 'node:test';
import between from '../../data/zones/between.json' with { type: 'json' };
import { has, withZone } from '../../test/parse-support.ts';
import type { Condition } from './condition-types.ts';
import { zone } from './parse-world.ts';

function wayBack(given: unknown): readonly Condition[] | undefined {
  return zone({ ...between, void: { ...between.void, wayBack: given } }, 'zone').void?.wayBack;
}

void test('the conditions on the way back into a void are read, and without any the way back is open', (): void => {
  assert.deepEqual(wayBack([{ type: 'visited', zone: 'hideout' }]), [{ type: 'visited', zone: 'hideout', not: false }]);
  assert.deepEqual(wayBack(undefined), []);
  assert.throws((): unknown => wayBack([{ type: 'visited' }]));
});

function unknownPlace(place: string): boolean {
  return has(withZone({ ...between, id: 'spare_mist', void: { ...between.void, wayBack: [{ type: 'visited', zone: place }] } }), `way back names unknown zone ${place}`);
}

void test('a way back that names a place the world does not have is a problem', (): void => {
  assert.equal(unknownPlace('no_such_place'), true);
  assert.equal(unknownPlace('between'), false);
});
