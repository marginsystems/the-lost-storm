import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color } from 'three';
import { dummy, offset, shapeArena } from '../../test/shape-support.ts';
import { must } from '../../test/support.ts';
import type { MonsterState, World } from '../../sim/world/types.ts';
import { createMonsterFx, MONSTER_FX, moodOf, primaryMod } from './monster-fx.ts';
import type { BurstOptions } from './particles.ts';

void test('elite mod moods classify elemental, regen, swift and general modifiers from data', (): void => {
  const world: World = shapeArena([]);
  assert.equal(moodOf(must(world.content.monsterMods.get('smouldering'), 'smouldering')), 'fire');
  assert.equal(moodOf(must(world.content.monsterMods.get('volatile'), 'volatile')), 'fire');
  assert.equal(moodOf(must(world.content.monsterMods.get('stormlit'), 'stormlit')), 'storm');
  assert.equal(moodOf(must(world.content.monsterMods.get('rimebound'), 'rimebound')), 'frost');
  assert.equal(moodOf(must(world.content.monsterMods.get('mending'), 'mending')), 'mend');
  assert.equal(moodOf(must(world.content.monsterMods.get('swift'), 'swift')), 'swift');
  assert.equal(moodOf(must(world.content.monsterMods.get('brutal'), 'brutal')), 'aura');
});

void test('an ordinary enemy notices the hero without fireworks, and an elite keeps its ring, flare and motes', (): void => {
  const world: World = shapeArena([]);
  const plain: MonsterState = dummy(world, offset(4, 0));
  const eliteBase: MonsterState = dummy(world, offset(5, 0));
  const elite: MonsterState = { ...eliteBase, def: { ...eliteBase.def, mods: ['stormlit'] } };
  const far: MonsterState = { ...eliteBase, id: eliteBase.id + 100, pos: offset(MONSTER_FX.eliteRange + 8, 0), def: { ...eliteBase.def, mods: ['smouldering'] } };
  world.monsters = [plain, elite, far];
  assert.equal(primaryMod(plain, world), null);
  assert.equal(primaryMod(elite, world)?.id, 'stormlit');
  const rings: number[] = [];
  const sprayAt: number[] = [];
  let flashes: number = 0;
  const fx = createMonsterFx(
    {
      spray(x: number, _y: number, _z: number, _color: Color, count: number, _overrides: Partial<BurstOptions>): void {
        for (let i: number = 0; i < count; i += 1) sprayAt.push(x);
      },
      ring(_x: number, _z: number, radius: number, _color: Color, _duration: number): void {
        rings.push(radius);
      },
      flashLight(): void {
        flashes += 1;
      },
      colorOf: (hex: string): Color => new Color(hex),
    },
    (): number => 0.5,
  );
  fx.onAggro(plain, world);
  assert.equal(rings.length, 0);
  assert.equal(flashes, 0);
  assert.equal(sprayAt.length, 0);
  fx.onAggro(elite, world);
  assert.deepEqual(rings, [MONSTER_FX.aggroRing]);
  assert.equal(flashes, 1);
  const beforeUpdate: number = sprayAt.length;
  fx.update(0.5, world);
  assert.ok(sprayAt.length > beforeUpdate);
  assert.ok(sprayAt.slice(beforeUpdate).every((x: number): boolean => Math.abs(x - elite.pos.x) < 2));
});
