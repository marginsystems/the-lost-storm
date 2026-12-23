import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, SkillDef } from '../../sim/content/types.ts';
import { createWorld } from '../../sim/world/create.ts';
import type { MonsterState, World, WorldEvent } from '../../sim/world/types.ts';
import { must } from '../../test/support.ts';
import { bigBurst, blowShare, createDeathBursts, deathElementOf, FALL } from './death-bursts.ts';
import type { BurstOptions } from './particles.ts';

const content: Content = loadContent();

function skillOf(id: string): SkillDef {
  return must(content.skills.get(id), id);
}

function damageKill(targetId: number, skill: SkillDef, burn: boolean = false): Extract<WorldEvent, { type: 'damage' }> {
  return {
    type: 'damage',
    sourceId: 1,
    targetId,
    targetTeam: 'monster',
    amount: 40,
    crit: false,
    killed: true,
    pos: { x: 4, z: 4 },
    direction: { x: 1, z: 0 },
    skill,
    burn,
    shoveGraced: false,
  };
}

void test('a killing blow is measured against the monster whole life', (): void => {
  assert.equal(blowShare(50, 100), 0.5);
  assert.equal(blowShare(-5, 100), 0);
  assert.equal(blowShare(50, 0), 0);
});

void test('only a blow far past the monster life bursts bigger, growing to a ceiling', (): void => {
  assert.equal(bigBurst(1), 0);
  assert.equal(bigBurst(FALL.bigFrom), 0);
  assert.ok(bigBurst((FALL.bigFrom + FALL.bigFull) / 2) > 0);
  assert.equal(bigBurst(FALL.bigFull), 1);
  assert.equal(bigBurst(100), 1);
});

void test('killing damage picks its elemental death burst from burn, lightning, water or shadow skills', (): void => {
  assert.equal(deathElementOf(damageKill(2, skillOf('cleave'), true)), 'burn');
  assert.equal(deathElementOf(damageKill(2, skillOf('fire_burst'))), 'burn');
  assert.equal(deathElementOf(damageKill(2, skillOf('storm_bolt'))), 'lightning');
  assert.equal(deathElementOf(damageKill(2, skillOf('downdraught_updraught'))), 'water');
  assert.equal(deathElementOf(damageKill(2, skillOf('umbra'))), 'shadow');
  assert.equal(deathElementOf(damageKill(2, skillOf('cleave'))), 'none');
});

void test('elemental kills produce their distinct rings, lights and sprays without adding extra camera shake', (): void => {
  const world: World = createWorld(content, { seed: 1, save: null });
  const target: MonsterState | undefined = world.monsters[0];
  assert.ok(target !== undefined);

  const sprays: { readonly color: number; readonly count: number }[] = [];
  const rings: { readonly radius: number; readonly color: number; readonly duration: number }[] = [];
  const lights: { readonly color: number; readonly intensity: number }[] = [];
  const shakes: number[] = [];

  const bursts = createDeathBursts({
    spray: (_x: number, _y: number, _z: number, color: Color, count: number, _overrides: Partial<BurstOptions>): void => {
      sprays.push({ color: color.getHex(), count });
    },
    ring: (_x: number, _z: number, radius: number, color: Color, duration: number): void => {
      rings.push({ radius, color: color.getHex(), duration });
    },
    flashLight: (_x: number, _y: number, _z: number, color: Color, intensity: number): void => {
      lights.push({ color: color.getHex(), intensity });
    },
    colorOf: (hex: string): Color => new Color(hex),
    trauma: (amount: number): void => {
      shakes.push(amount);
    },
    scatter: (): void => undefined,
    density: (): number => 1,
    bone: new Color(0xd8ccb8),
  });

  bursts.handle(
    [
      damageKill(target.id, skillOf('storm_bolt')),
      { type: 'death', actorId: target.id, team: 'monster', pos: target.pos, direction: { x: 1, z: 0 } },
    ],
    world,
  );
  assert.equal(shakes.length, 0);
  const lightningRing = must(rings[0], 'lightning ring');
  assert.equal(lightningRing.color, FALL.lightningTint);
  assert.equal(lightningRing.duration, FALL.lightningRingTime);
  assert.ok(lights.some((entry): boolean => entry.color === FALL.lightningTint && entry.intensity === FALL.lightningLight));
  assert.ok(sprays.some((entry): boolean => entry.color === FALL.lightningTint && entry.count === FALL.lightningSparks));

  sprays.length = 0;
  rings.length = 0;
  lights.length = 0;

  bursts.handle(
    [
      damageKill(target.id, skillOf('downdraught_updraught')),
      { type: 'death', actorId: target.id, team: 'monster', pos: target.pos, direction: { x: 1, z: 0 } },
    ],
    world,
  );
  assert.equal(shakes.length, 0);
  const waterRing = must(rings[0], 'water ring');
  assert.equal(waterRing.color, FALL.waterTint);
  assert.equal(waterRing.duration, FALL.waterRingTime);
  assert.ok(lights.some((entry): boolean => entry.color === FALL.waterTint && entry.intensity === FALL.waterLight));
  assert.ok(sprays.some((entry): boolean => entry.color === FALL.waterTint && entry.count === FALL.waterDrops));

  sprays.length = 0;
  rings.length = 0;
  lights.length = 0;

  bursts.handle(
    [
      damageKill(target.id, skillOf('umbra')),
      { type: 'death', actorId: target.id, team: 'monster', pos: target.pos, direction: { x: 1, z: 0 } },
    ],
    world,
  );
  assert.equal(shakes.length, 0);
  const shadowRing = must(rings[0], 'shadow ring');
  assert.equal(shadowRing.color, FALL.shadowTint);
  assert.equal(shadowRing.duration, FALL.shadowRingTime);
  assert.ok(lights.some((entry): boolean => entry.color === FALL.shadowTint && entry.intensity === FALL.shadowLight));
  assert.ok(sprays.some((entry): boolean => entry.color === FALL.shadowTint && entry.count === FALL.shadowWisps));
});
