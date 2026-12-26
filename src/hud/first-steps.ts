import type { ObjectiveDef } from '../../sim/content/types.ts';
import { xpToNextLevel } from '../../sim/progression.ts';
import { t } from '../../sim/text/translate.ts';
import { awaitedLevel } from '../../sim/world/objective.ts';
import type { GroundItem, World } from '../../sim/world/types.ts';

export function firstSteps(world: World, objective: ObjectiveDef): string | null {
  if (world.zone.void === null || objective.type !== 'either' || world.player.equipped.weapon !== null) return null;
  const weapon: GroundItem | undefined = world.ground.find((item: GroundItem): boolean =>
    item.find !== null && world.zone.void?.encounters.some((entry): boolean => entry.id === item.find && entry.find.type === 'item' && entry.find.equip) === true);
  if (weapon?.content.kind !== 'item') return null;
  const name: string | undefined = world.content.itemBases.get(weapon.content.item.base)?.name;
  return name === undefined ? null : t('Pick up the {weapon}', { weapon: name });
}

export function thirdLevel(world: World): { line: string; share: number } | null {
  const player = world.player;
  if (player.level !== 2 || !player.alive || world.zone.moments?.combat !== true) return null;
  const needed: number = xpToNextLevel(world.content.player.xp, player.level);
  const xp: number = Math.ceil(needed - player.xp);
  if (xp <= 0) return null;
  const points: number = world.content.chart.pointsPerLevel;
  return { line: t('{xp} XP to level 3 · +{points} skill points', { xp, points }), share: player.xp / needed };
}

export function levelGoal(world: World, objective: ObjectiveDef | null): string {
  const player = world.player;
  if (objective?.type !== 'reach') return '';
  if (world.player.level === 2) return thirdLevel(world)?.line ?? '';
  if (world.zone.moments?.combat !== true || !player.alive || player.level !== 1 || player.xp <= 0) return '';
  const remaining: number = Math.ceil(xpToNextLevel(world.content.player.xp, player.level) - player.xp);
  return remaining > 0 ? t('Fight nearby packs · {xp} XP to level 2', { xp: remaining }) : '';
}

export function climbGoal(world: World, objective: ObjectiveDef | null): string {
  if (objective === null || awaitedLevel(world, objective) === null) return '';
  if (objective.meanwhile !== world.zone.id) return objective.waiting;
  const player = world.player;
  const remaining: number = Math.ceil(xpToNextLevel(world.content.player.xp, player.level) - player.xp);
  return t('Fight where the lightning strikes · {xp} XP to level {level}', { xp: remaining, level: player.level + 1 });
}
