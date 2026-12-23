import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from './content.ts';
import { rigCloth } from './parse-rig-cloth.ts';
import type { RigCloth } from './rig-types.ts';

const PANEL = { bone: 'pelvis', from: [-0.1, 0.2, 0.1], to: [0.1, 1, 0.2], rows: 3 } as const;
const HANG = { stiffness: 3, tipStiffness: 1, damping: 1, drag: 1, gravity: 1, wind: 0, radius: 0.02, maxAngleDegrees: 120 } as const;
const COLLIDER = { from: 'thigh_l', to: 'calf_l', radius: 0.1 } as const;

function read(panel: unknown): () => RigCloth {
  return (): RigCloth => rigCloth({ panels: [panel], hang: HANG, colliders: [] }, 'rig.cloth');
}

void test('a cloth names its panels, how they hang and what they hang against', (): void => {
  const cloth: RigCloth = rigCloth({ panels: [PANEL], hang: HANG, colliders: [COLLIDER] }, 'rig.cloth');
  assert.deepEqual(cloth, { panels: [PANEL], hang: HANG, colliders: [COLLIDER] });
});

void test('a panel turned inside out or cut into part of a row is refused', (): void => {
  assert.throws(read({ ...PANEL, to: [0.1, 0.1, 0.2] }), /rig\.cloth\.panels\[0\]\.to/);
  assert.throws(read({ ...PANEL, rows: 2.5 }), /rig\.cloth\.panels\[0\]\.rows/);
});

void test('a panel may curve around the body and may name the one garment it is made of', (): void => {
  const curved = { ...PANEL, columns: [[-0.1, 0], [0, 0.2], [0.1, 0]], garment: [0, 0.5, 0.2] } as const;
  assert.deepEqual(read(curved)().panels, [curved]);
  assert.throws(read({ ...PANEL, columns: [] }), /rig\.cloth\.panels\[0\]\.columns/);
  assert.throws(read({ ...PANEL, columns: [[0, 0.2, 1]] }), /rig\.cloth\.panels\[0\]\.columns\[0\]/);
  assert.throws(read({ ...PANEL, garment: [0, 1] }), /rig\.cloth\.panels\[0\]\.garment/);
});

void test('every cloth in the game hangs from joints its own rig lists', (): void => {
  for (const rig of loadContent().rigs.values()) {
    const cloth: RigCloth | undefined = rig.private?.cloth;
    if (cloth === undefined) continue;
    const joints: ReadonlySet<string> = new Set<string>(Object.values(rig.bodyParts).flat());
    const named: readonly string[] = [...cloth.panels.map((panel): string => panel.bone), ...cloth.colliders.flatMap((collider): string[] => [collider.from, collider.to])];
    assert.deepEqual(named.filter((name: string): boolean => !joints.has(name)), [], rig.id);
  }
});
