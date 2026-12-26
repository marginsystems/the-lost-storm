import type { RigDef } from '../../sim/content/types.ts';
import type { MonsterState, World } from '../../sim/world/types.ts';
import { renderBudget } from '../mobile/quality.ts';
import { BODY_BUILD } from './body-build.ts';
import type { MonsterEntry, MonsterRoster } from './monster-roster.ts';
import type { MonsterTints } from './monster-tints.ts';
import { SIGHT, type Sight } from './sight.ts';

export const MONSTER_RANGE = {
  arrival: 42,
  ahead: 5,
  keep: 10,
  aheadPerFrame: 1,
} as const;

export interface MonsterRange {
  begin(world: World, sameZone: boolean): void;
  entryFor(world: World, monster: MonsterState, settingUp: boolean, floor: number): MonsterEntry | null;
}

function engaged(monster: MonsterState): boolean {
  return !monster.alive || monster.aggro || monster.returning || monster.action !== null || monster.life < monster.maxLife
    || monster.yielded || monster.def.boss !== null || monster.def.crest !== undefined;
}

function rigHeight(rig: RigDef): number {
  const base: number = rig.height * rig.scale + rig.lift;
  const body = rig.private;
  if (body === undefined) return base;
  return Math.max(base, (body.height ?? rig.height) * (body.scale ?? rig.scale) + (body.lift ?? rig.lift));
}

export function nearArrival(world: World, monster: MonsterState): boolean {
  const { x, z } = world.player.pos;
  return engaged(monster) || Math.hypot(monster.pos.x - x, monster.pos.z - z) <= MONSTER_RANGE.arrival;
}

export function createMonsterRange(roster: Pick<MonsterRoster, 'entryFor' | 'get' | 'retire' | 'release'>, sight: Sight, tints: Pick<MonsterTints, 'forget'>): MonsterRange {
  const placed: Set<number> = new Set();
  let mobile: boolean = false;
  let ahead: number = 0;
  return {
    begin(world: World, sameZone: boolean): void {
      mobile = renderBudget().name === 'mobile';
      ahead = 0;
      if (sameZone) return;
      placed.clear();
      if (mobile) for (const monster of world.monsters) placed.add(monster.id);
    },
    entryFor(world: World, monster: MonsterState, settingUp: boolean, floor: number): MonsterEntry | null {
      const standing: boolean = settingUp || placed.has(monster.id);
      if (!mobile || engaged(monster) || (!standing && monster.spawnTime > 0)) return roster.entryFor(world, monster, standing);
      const entry: MonsterEntry | undefined = roster.get(monster.id);
      if (entry !== undefined && (entry.swap !== null || entry.echo !== null)) return entry;
      const rig: RigDef | undefined = world.content.rigs.get(monster.def.rig);
      if (rig === undefined) return roster.entryFor(world, monster, standing);
      const height: number = Math.max(entry?.view.height ?? 0, rigHeight(rig) * monster.def.scale * (1 + BODY_BUILD.size));
      const { x, z } = monster.pos;
      const y: number = floor + height / 2;
      const radius: number = height * SIGHT.drawReach;
      if (entry !== undefined) {
        if (sight.sees(x, y, z, radius + MONSTER_RANGE.keep)) return entry;
        entry.view.wake(null);
        entry.view.rig.setFade(1);
        tints.forget(monster.id);
        roster.retire(entry);
        roster.release(monster.id);
        return null;
      }
      if (!sight.sees(x, y, z, radius)) {
        if (ahead >= MONSTER_RANGE.aheadPerFrame || !sight.sees(x, y, z, radius + MONSTER_RANGE.ahead)) return null;
        ahead += 1;
      }
      return roster.entryFor(world, monster, standing);
    },
  };
}
