import type { ReadonlyVec2, Vec2 } from '../math.ts';
import { normalize } from '../math.ts';
import { endAreas } from './areas.ts';
import { kill } from './combat.ts';
import type { EchoState, HazardState, MonsterState, ProjectileState, QueuedShot, World, WorldEvent } from './types.ts';

function winnerOf(world: World, boss: MonsterState): number | null {
  const blow: WorldEvent | undefined = world.events.find((event: WorldEvent): boolean => event.type === 'damage' && event.killed && event.targetId === boss.id);
  return blow?.type === 'damage' ? blow.sourceId : null;
}

function awayFrom(centre: ReadonlyVec2, pos: ReadonlyVec2): Vec2 {
  return normalize({ x: pos.x - centre.x, z: pos.z - centre.z }, { x: 0, z: 1 });
}

function endAttacks(world: World, boss: MonsterState): void {
  world.echoes = world.echoes.filter((echo: EchoState): boolean => echo.ownerId !== boss.id);
  world.hazards = world.hazards.filter((hazard: HazardState): boolean => hazard.ownerId !== boss.id || hazard.skill.id === boss.def.deathSkill);
  world.shots = world.shots.filter((shot: QueuedShot): boolean => shot.projectile.ownerId !== boss.id);
  for (const shot of world.projectiles) if (shot.ownerId === boss.id) world.events.push({ type: 'projectile_end', id: shot.id, pos: { ...shot.pos }, hit: false, skill: shot.skill });
  world.projectiles = world.projectiles.filter((shot: ProjectileState): boolean => shot.ownerId !== boss.id);
  endAreas(world, boss.id);
}

export function endBossFight(world: World, boss: MonsterState): void {
  if (world.runTrial?.wardenId === boss.id || world.zone.duel !== null) return;
  endAttacks(world, boss);
  const winner: number | null = winnerOf(world, boss);
  const called: readonly MonsterState[] = world.monsters.filter((monster: MonsterState): boolean => monster.alive && monster.summonerId === boss.id);
  for (const monster of called) kill(world, monster, awayFrom(boss.pos, monster.pos), winner);
}
