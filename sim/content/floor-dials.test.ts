import assert from 'node:assert/strict';
import { test } from 'node:test';
import dials from '../../data/floor-dials.json' with { type: 'json' };
import { loadContent } from './content.ts';
import type { FloorDial } from './floor-dials.ts';
import { readFloorDials } from './floor-dials.ts';
import type { Content, ZoneDef, ZoneScatter } from './types.ts';

const CONTENT: Content = loadContent();
const DIAL = { id: 'a', x: 1, z: 2, radius: 3, turnDegrees: 45, surface: 'hall_stone', metal: '#ffffff', patina: '#ffffff', hour: 3, minute: 20, lost: 0.1 };

void test('a dial needs a size, a place and a share of lost slabs', () => {
  assert.equal(readFloorDials([DIAL]).get('a')?.radius, 3);
  assert.throws(() => readFloorDials([{ ...DIAL, radius: 0 }]), /radius/);
  assert.throws(() => readFloorDials([{ ...DIAL, lost: 2 }]), /lost/);
  assert.throws(() => readFloorDials([{ ...DIAL, metal: 'gold' }]), /metal/);
  assert.throws(() => readFloorDials([DIAL, DIAL]), /floor dials/);
});

void test('every dial lies on the floor of a real zone, in a stone that zone already loads', () => {
  for (const dial of readFloorDials(dials).values()) {
    const zone: ZoneDef | undefined = CONTENT.zones.get(dial.id);
    assert.ok(zone !== undefined, dial.id);
    const standing: readonly string[] = [...zone.props.map((placed): string => placed.prop), ...zone.scatter.flatMap((scatter: ZoneScatter): readonly string[] => scatter.props)];
    const worn: Set<string> = new Set(standing.flatMap((prop: string): readonly string[] => Object.values(CONTENT.props.get(prop)?.surfaces ?? {})));
    assert.ok(worn.has(dial.surface), `${dial.id} loads ${dial.surface}`);
    assert.ok(floorShare(zone, dial) > 0.9, `${dial.id} has floor under its dial`);
  }
});

function floorShare(zone: ZoneDef, dial: FloorDial): number {
  let inside = 0;
  let floor = 0;
  for (let x = -dial.radius; x <= dial.radius; x += 0.5) {
    for (let z = -dial.radius; z <= dial.radius; z += 0.5) {
      if (Math.hypot(x, z) > dial.radius) continue;
      inside += 1;
      const letter: string = zone.tiles[Math.floor((dial.z + z) / zone.cellSize)]?.[Math.floor((dial.x + x) / zone.cellSize)] ?? ' ';
      if (letter !== ' ') floor += 1;
    }
  }
  return floor / inside;
}
