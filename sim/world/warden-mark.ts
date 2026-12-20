import { distance } from '../math.ts';
import { lineOfSight } from '../nav/grid.ts';
import { offenceOf } from './combat.ts';
import { placeHazard, WARDEN_MARK } from './hazards.ts';
import { LADDER } from './run-state.ts';
import { stunned } from './stun.ts';
import type { PlayerState, World } from './types.ts';

export function stepWardenMark(world: World): void {
  const trial = world.runTrial;
  if (trial === null || trial.cleared || trial.wardenId === null || trial.depth <= LADDER.initial) return;
  const skill = world.content.skills.get(WARDEN_MARK);
  if (skill === undefined) return;
  trial.nextMark ??= world.time + skill.cooldown;
  if (world.time < trial.nextMark) return;
  const warden = world.monsters.find((monster): boolean => monster.id === trial.wardenId);
  if (warden === undefined || !warden.alive || !warden.aggro || stunned(warden)) return;
  let target: PlayerState | null = null;
  let range: number = skill.engageRange;
  for (const hero of world.heroes) {
    if (!hero.alive || hero.invulnerable > 0) continue;
    const gap: number = distance(warden.pos, hero.pos);
    if (gap > range || !lineOfSight(world.grid, warden.pos, hero.pos)) continue;
    target = hero;
    range = gap;
  }
  if (target === null) return;
  placeHazard(world, offenceOf(warden), skill, target.pos);
  trial.nextMark = world.time + skill.cooldown;
}
