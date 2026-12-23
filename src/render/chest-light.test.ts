import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Color } from 'three';
import type { ChestLightKit } from './chest-light.ts';
import { CHEST_LIGHT, lightChest } from './chest-light.ts';
import type { BurstOptions } from './particles.ts';

interface Sprayed {
  readonly y: number;
  readonly count: number;
  readonly options: Partial<BurstOptions>;
}

interface Seen {
  readonly sprays: Sprayed[];
  readonly flashes: number[];
  readonly spots: string[];
}

function recorded(): { readonly kit: ChestLightKit; readonly seen: Seen } {
  const seen: Seen = { sprays: [], flashes: [], spots: [] };
  const kit: ChestLightKit = {
    spray(x: number, y: number, z: number, _color: Color, count: number, options: Partial<BurstOptions>): void {
      seen.spots.push(`${x},${z}`);
      seen.sprays.push({ y, count, options });
    },
    ring(x: number, z: number): void {
      seen.spots.push(`${x},${z}`);
    },
    flashLight(x: number, y: number, z: number): void {
      seen.spots.push(`${x},${z}`);
      seen.flashes.push(y);
    },
    trauma(): void {},
  };
  return { kit, seen };
}

void test('an opened chest lights up from inside: every light starts at the chest, in its mouth', (): void => {
  const { kit, seen } = recorded();
  lightChest(kit, { x: 4, z: -2 });
  assert.deepEqual(new Set(seen.spots), new Set(['4,-2']));
  assert.ok(seen.sprays.every((spray: Sprayed): boolean => spray.y === CHEST_LIGHT.mouth));
  assert.equal(seen.flashes.length, 1);
  assert.ok((seen.flashes[0] ?? 0) > CHEST_LIGHT.mouth);
});

void test('the glow stays in the chest while the sparks leave it and the motes outlast both', (): void => {
  const { kit, seen } = recorded();
  lightChest(kit, { x: 0, z: 0 });
  const [heart, sparks, motes] = seen.sprays;
  assert.ok(heart !== undefined && sparks !== undefined && motes !== undefined);
  assert.ok((heart.options.lift?.max ?? 1) * (heart.options.life?.max ?? 1) < 0.6);
  assert.ok((sparks.options.lift?.min ?? 0) > (motes.options.lift?.max ?? 0));
  assert.ok((motes.options.life?.max ?? 0) > (heart.options.life?.max ?? 0));
  assert.ok((heart.options.size?.min ?? 0) > (sparks.options.size?.max ?? 0));
});
