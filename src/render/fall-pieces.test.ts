import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color } from 'three';
import { dummy, offset, shapeArena } from '../../test/shape-support.ts';
import type { BodyMaterial } from '../../sim/content/types.ts';
import type { MonsterState, World } from '../../sim/world/types.ts';
import type { DeathBursts } from './death-bursts.ts';
import { createDeathBursts } from './death-bursts.ts';
import type { FallenBody } from './fall-pieces.ts';
import { FALL_PIECES, fallPieces, fallWisps, isMatter } from './fall-pieces.ts';
import type { Mote, Shed } from './hit-matter.ts';
import { HIT_LOOKS } from './hit-matter.ts';

const TINT: number = 0xd08a5a;
const LONGEST: number = 0.56;
const WIDEST_PIECE: number = 0.1;
const MATERIALS: readonly BodyMaterial[] = ['bone', 'flesh', 'hide', 'chitin', 'armour'];

function body(material: BodyMaterial, big: number): FallenBody {
  return { x: 3, z: 5, dirX: 1, dirZ: 0, material, big };
}

function colorsOf(material: BodyMaterial): readonly number[] {
  return HIT_LOOKS[material].filter(isMatter).flatMap((look: Shed): readonly number[] => look.colors);
}

function half(): number {
  return 0.5;
}

void test('a fallen body leaves pieces of itself, thrown the way the blow went, and no light', (): void => {
  for (const material of MATERIALS) {
    const pieces: Mote[] = fallPieces(body(material, 0), 1, half);
    assert.ok(pieces.length > 0, material);
    assert.ok(pieces.every((piece: Mote): boolean => piece.cover > 0 && piece.vx > 0), material);
  }
});

void test('each body falls apart in its own colours: flesh, hide, chitin, bone and iron', (): void => {
  for (const material of MATERIALS) {
    const thrown: Set<number> = new Set<number>(fallPieces(body(material, 1), 1, Math.random).map((piece: Mote): number => piece.color));
    assert.ok(thrown.size > 0, material);
    for (const color of thrown) assert.ok(colorsOf(material).includes(color), material);
  }
  assert.equal(new Set<string>(MATERIALS.map((material: BodyMaterial): string => colorsOf(material).join())).size, MATERIALS.length);
});

void test('nothing a death throws is a wide ball or stays long enough to hide the fall', (): void => {
  for (const material of MATERIALS) {
    const thrown: Mote[] = [...fallPieces(body(material, 1), 1, Math.random), ...fallWisps(3, 5, TINT, 1, Math.random)];
    for (const mote of thrown) {
      assert.ok(mote.life <= LONGEST, material);
      if (mote.kind === 'streak') assert.ok(mote.size < WIDEST_PIECE, material);
      else assert.ok(mote.cover > 0, material);
    }
  }
});

void test('a blow far past its life throws more pieces, and faster', (): void => {
  const plain: Mote[] = fallPieces(body('flesh', 0), 1, half);
  const huge: Mote[] = fallPieces(body('flesh', 1), 1, half);
  assert.ok(huge.length > plain.length * 1.5);
  assert.ok((huge[0]?.vx ?? 0) > (plain[0]?.vx ?? 0));
});

void test('the wisps rise around the body and leave the middle clear', (): void => {
  const wisps: Mote[] = fallWisps(3, 5, TINT, 1, Math.random);
  assert.equal(wisps.length, FALL_PIECES.wisps);
  for (const wisp of wisps) {
    assert.ok(Math.hypot(wisp.x - 3, wisp.z - 5) >= FALL_PIECES.wispNear - 1e-9);
    assert.ok(wisp.vy > 0);
    assert.equal(wisp.color, TINT);
  }
});

interface Recorded {
  readonly bursts: DeathBursts;
  readonly thrown: Mote[];
  readonly sprays: Color[];
}

function recorder(): Recorded {
  const thrown: Mote[] = [];
  const sprays: Color[] = [];
  const bursts: DeathBursts = createDeathBursts({
    spray: (_x: number, _y: number, _z: number, color: Color): void => void sprays.push(color),
    ring: (): void => undefined,
    flashLight: (): void => undefined,
    colorOf: (hex: string): Color => new Color(hex),
    trauma: (): void => undefined,
    scatter: (_x: number, _z: number, motes: readonly Mote[]): void => void thrown.push(...motes),
    density: (): number => 1,
    bone: new Color(0xe9e2cf),
  });
  return { bursts, thrown, sprays };
}

void test('a plain kill throws its pieces and wisps once and sprays no round light over the body', (): void => {
  const world: World = shapeArena(['cleave']);
  const monster: MonsterState = dummy(world, offset(2, 0));
  const { bursts, thrown, sprays } = recorder();
  bursts.handle([{ type: 'death', actorId: monster.id, team: 'monster', pos: monster.pos, direction: { x: 1, z: 0 } }], world);
  assert.equal(sprays.length, monster.def.mods.length > 0 || monster.def.boss !== null ? 1 : 0);
  assert.equal(thrown.filter((mote: Mote): boolean => mote.cover === 0).length, FALL_PIECES.wisps);
  assert.ok(thrown.some((mote: Mote): boolean => mote.cover > 0));
});

void test('a hero who falls sheds what a body sheds, thrown on from the blow, and no round light', (): void => {
  const world: World = shapeArena(['cleave']);
  const { bursts, thrown, sprays } = recorder();
  bursts.handle([{ type: 'death', actorId: world.player.id, team: 'player', pos: world.player.pos, direction: { x: 1, z: 0 } }], world);
  assert.equal(sprays.length, 0);
  assert.ok(thrown.length > 0);
  assert.ok(thrown.every((mote: Mote): boolean => mote.cover > 0));
  assert.ok(thrown.reduce((sum: number, mote: Mote): number => sum + mote.vx, 0) > 0);
});
