import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rig } from './parse-rigs.ts';
import { ContentError } from './read.ts';
import type { RigDef } from './types.ts';

const LIGHT: Readonly<Record<string, unknown>> = { color: '#ff5a1f', paint: [1, -1.6, -1.2], strength: 2, core: 0.2, coreGain: 3, from: 0.01, full: 0.05, low: 1.2, high: 1.9 };

function lit(light: Readonly<Record<string, unknown>> | undefined): RigDef {
  return rig({
    id: 'husk',
    url: 'husk.glb',
    clipFolder: 'clips',
    scale: 1,
    yawOffsetDegrees: 0,
    height: 1.8,
    rootMotionBone: null,
    gaits: [{ clip: 'Walk', groundSpeed: 1 }],
    clips: { idle: 'Idle', run: 'Run', hit: ['Hit'], death: ['Death'], actions: {} },
    sockets: {},
    hiddenNodes: [],
    bodyParts: {},
    private: { model: 'own.glb', ...(light === undefined ? {} : { innerLight: light }) },
  }, 'rig');
}

void test('a private body may burn from inside, named by the paint it lights and the height it stays within', (): void => {
  assert.deepEqual(lit(LIGHT).private?.innerLight, LIGHT);
  assert.equal(lit(undefined).private?.innerLight, undefined);
  assert.deepEqual(lit({ ...LIGHT, facets: 18 }).private?.innerLight, { ...LIGHT, facets: 18 });
});

void test('a private body may wear a crown that splits over its fire', (): void => {
  const crown: Readonly<Record<string, unknown>> = { at: [0, 2, 0], reach: 0.2, cells: 16 };
  assert.deepEqual(lit({ ...LIGHT, crown }).private?.innerLight, { ...LIGHT, crown });
  assert.throws((): unknown => lit({ ...LIGHT, crown: { ...crown, reach: 0 } }), ContentError);
  assert.throws((): unknown => lit({ ...LIGHT, crown: { ...crown, cells: 0 } }), ContentError);
});

void test('an inner light with no range to rise through, or no height to fill, is refused', (): void => {
  assert.throws((): unknown => lit({ ...LIGHT, full: 0.01 }), ContentError);
  assert.throws((): unknown => lit({ ...LIGHT, high: 1.2 }), ContentError);
  assert.throws((): unknown => lit({ ...LIGHT, paint: [1, 2] }), ContentError);
  assert.throws((): unknown => lit({ ...LIGHT, strength: 0 }), ContentError);
  assert.throws((): unknown => lit({ ...LIGHT, facets: 0 }), ContentError);
});
