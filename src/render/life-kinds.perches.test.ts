import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { readLife } from './life-kinds.ts';
import type { LifeGroup } from './life-kinds.ts';

const CROW: Record<string, unknown> = { id: 'crow', form: 'bird', size: 0.5, colour: '#333333', flee: 6, speed: 6, circleRadius: 6, circleHeight: 7, circleSpeed: 0.5, settle: 4, flapRate: 3 };

function read(group: Record<string, unknown>): LifeGroup {
  const places: unknown = [{ zone: 'between', frame: 'shore', groups: [{ kind: 'crow', x: 0, z: 0, count: 2, ...group }] }];
  return must(must(readLife({ kinds: [CROW], places }).places[0], 'place').groups[0], 'group');
}

void test('a group may name where its creatures sit and how near a hero may come', (): void => {
  const group: LifeGroup = read({ flee: 9, perches: [[1, 2.5, -3]] });
  assert.equal(group.flee, 9);
  assert.deepEqual(group.perches, [[1, 2.5, -3]]);
  assert.equal(read({}).perches, undefined);
});

void test('a perch without a height, or more perches than creatures, is refused', (): void => {
  assert.throws((): unknown => read({ perches: [[1, 2]] }), /height/);
  assert.throws((): unknown => read({ perches: [[0, 1, 0], [1, 1, 0], [2, 1, 0]] }), /every perch/);
});
