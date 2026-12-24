import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from './content.ts';
import { rigCoat } from './parse-rig-coat.ts';
import { ContentError } from './read.ts';
import type { MonsterDef } from './types.ts';

const COAT: Readonly<Record<string, unknown>> = { kind: 'fur', dull: 0.2, pale: '#7d6c5c', depth: 1, marks: 0, eyes: { color: '#ff7a22', part: 'Eyes' } };
const CAVE_BEASTS: readonly string[] = ['rat', 'spider', 'weaver', 'sporecap', 'cave_wasp', 'bat', 'wolf'];

void test('a coat reads its eyes from a part of the body or from a place on the head', (): void => {
  assert.deepEqual(rigCoat(COAT, 'coat').eyes, { color: '#ff7a22', part: 'Eyes', at: null, size: 0 });
  assert.deepEqual(rigCoat({ ...COAT, eyes: { color: '#ff7a22', at: [0.1, 0.2, 0.3], size: 0.02 } }, 'coat').eyes, { color: '#ff7a22', part: null, at: [0.1, 0.2, 0.3], size: 0.02 });
});

void test('a coat with no bare skin and no rim says so', (): void => {
  const { bare, rim } = rigCoat(COAT, 'coat');
  assert.deepEqual(bare, []);
  assert.equal(rim, 0);
});

void test('a coat of an unknown kind, too deep, or with eyes in two places is refused', (): void => {
  assert.throws((): unknown => rigCoat({ ...COAT, kind: 'silk' }, 'coat'), ContentError);
  assert.throws((): unknown => rigCoat({ ...COAT, depth: 2 }, 'coat'), ContentError);
  assert.throws((): unknown => rigCoat({ ...COAT, eyes: { color: '#ff7a22', part: 'Eyes', at: [0, 0, 0], size: 0.02 } }, 'coat'), ContentError);
  assert.throws((): unknown => rigCoat({ ...COAT, eyes: { color: '#ff7a22', at: [0, 0, 0] } }, 'coat'), ContentError);
});

void test('a coat of bone needs a place for its sockets, because they are carved into the skull', (): void => {
  const eyes: Readonly<Record<string, unknown>> = { color: '#ff7a22', at: [0.1, 0.2, 0.3], size: 0.02 };
  assert.equal(rigCoat({ ...COAT, kind: 'bone', eyes }, 'coat').kind, 'bone');
  assert.throws((): unknown => rigCoat({ ...COAT, kind: 'bone' }, 'coat'), ContentError);
});

void test('every beast of the first caves wears a coat', (): void => {
  const { monsters, rigs } = loadContent();
  for (const id of CAVE_BEASTS) {
    const monster: MonsterDef | undefined = monsters.get(id);
    assert.ok(monster !== undefined && rigs.get(monster.rig)?.coat !== undefined, id);
  }
});
