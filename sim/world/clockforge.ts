import type { ForgeDef } from '../content/run-table-types.ts';
import type { MonsterDef } from '../content/types.ts';
import type { Vec2 } from '../math.ts';
import { distance } from '../math.ts';
import { lineOfSight, lineWalkable, nearestWalkable, routedGrid } from '../nav/grid.ts';
import { createRng } from '../rng.ts';
import { t } from '../text/translate.ts';
import { dropOnGround } from './ground.ts';
import { makeItem } from './ledger.ts';
import { lootOwner } from './party.ts';
import { FORGE_HISTORY } from './run-save.ts';
import { LADDER, depthLevel } from './run-state.ts';
import type { ForgeClear, RunSetup } from './run-types.ts';
import { spawnMonster } from './spawn.ts';
import type { MonsterState, World } from './types.ts';

const LAYOUT = { turns: 24, rings: [6, 4, 8], snap: 1, apart: 3, first: 1, offset: 0.8, middle: 4, high: 7 } as const;

export function forgeOpen(world: World): boolean {
  const forge: ForgeDef = world.content.runTable.forge;
  return world.player.flags[forge.flag] === forge.value;
}

export function forged(world: World, setup: RunSetup): boolean {
  return forgeOpen(world) && setup.pins.some((pin): boolean => pin.condition === world.content.runTable.forge.condition);
}

export function nextForge(world: World): number {
  return (world.run.forge?.at(-1)?.number ?? 0) + 1;
}

export function forgeSeed(world: World, setup: RunSetup): number {
  const table = world.content.runTable;
  return (nextForge(world) * (table.depths.max + 1) + setup.depth) * table.levels.length + table.levels.indexOf(setup.zone);
}

export function forgeWarden(world: World, setup: RunSetup, def: MonsterDef): MonsterDef {
  if (!forged(world, setup)) return def;
  const table = world.content.runTable;
  const final: boolean = setup.depth >= LADDER.initial;
  const name: string = final ? t('The Last Hour') : t('Keeper of the Forge');
  return { ...def, name, life: def.life * (final ? table.forge.finalLife : table.forge.wardenLife) };
}

export function clockSpots(world: World, origin: Vec2, warden: Vec2, seed: number, count: number): Vec2[] {
  const grid = routedGrid(world.grid);
  const spots: Vec2[] = [];
  const start: number = createRng(seed).range(0, Math.PI * 2);
  for (const radius of LAYOUT.rings) {
    for (let step: number = 0; step < LAYOUT.turns && spots.length < count; step += 1) {
      const angle: number = start + Math.PI * 2 * (step / LAYOUT.turns + spots.length / count);
      const at: Vec2 | null = nearestWalkable(grid, { x: origin.x + Math.cos(angle) * radius, z: origin.z + Math.sin(angle) * radius }, LAYOUT.snap);
      if (at === null || !lineWalkable(grid, origin, at) || !lineOfSight(world.grid, origin, at)) continue;
      if ([origin, warden, ...spots].some((other: Vec2): boolean => distance(at, other) < LAYOUT.apart)) continue;
      if (world.heroes.some((hero): boolean => distance(at, hero.pos) < LAYOUT.apart)) continue;
      spots.push(at);
    }
  }
  return spots;
}

export function lightClocks(world: World, setup: RunSetup, warden: MonsterState, near: Vec2): void {
  if (!forged(world, setup) || world.runTrial === null) return;
  const rules: ForgeDef = world.content.runTable.forge;
  const base: MonsterDef | undefined = world.content.monsters.get(rules.clock);
  if (base?.behaviour.type !== 'fixed') return;
  const count: number = Math.min(rules.attacks.length, setup.depth >= LAYOUT.high ? 3 : setup.depth >= LAYOUT.middle ? 2 : 1);
  const seed: number = forgeSeed(world, setup);
  const spots: Vec2[] = clockSpots(world, near, warden.pos, seed, count);
  world.runTrial.clocks = spots.map((at: Vec2, index: number): number => {
    const skill: string = rules.attacks[(seed + index) % rules.attacks.length] ?? base.skill;
    const def: MonsterDef = {
      ...base, name: t('Forge Clock'), skill, faction: warden.def.faction,
      life: Math.max(1, warden.def.life * rules.clockLife), scalesLife: warden.def.scalesLife,
      damageMin: warden.def.damageMin * rules.clockDamage, damageMax: warden.def.damageMax * rules.clockDamage,
    };
    const clock: MonsterState = spawnMonster(world, def, warden.packId, at, { summonerId: warden.id, scatter: 0, revived: true, level: warden.level });
    clock.restTime = LAYOUT.first + LAYOUT.offset * index;
    clock.aggro = true;
    return clock.id;
  });
}

export function livingClocks(world: World): MonsterState[] {
  const ids: readonly number[] = world.runTrial?.clocks ?? [];
  return world.monsters.filter((monster: MonsterState): boolean => monster.alive && ids.includes(monster.id));
}

export function bankForge(world: World, setup: RunSetup, at: Vec2): number {
  if (!forged(world, setup) || world.runTrial === null || world.runTrial.wardenId === null) return 1;
  const clocks: MonsterState[] = livingClocks(world);
  const record: ForgeClear = { number: nextForge(world), zone: setup.zone, depth: setup.depth, standing: clocks.length, total: world.runTrial.clocks?.length ?? 0 };
  for (const clock of clocks) {
    clock.alive = false;
    clock.life = 0;
    clock.action = null;
  }
  world.run.forge = [...(world.run.forge ?? []), record].slice(-FORGE_HISTORY);
  const level: number = Math.min(world.content.player.xp.maxLevel, depthLevel(world.content.runTable.depths, setup.depth));
  const item = makeItem(world, level, null, world.content.runTable.forge.rarity, { kind: 'forge', number: record.number, zone: setup.zone });
  if (item !== null) dropOnGround(world, at, { kind: 'item', item }, lootOwner(world, world.player));
  return 1 + clocks.length * world.content.runTable.forge.goldPerClock;
}
