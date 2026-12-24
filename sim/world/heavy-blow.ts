import type { SkillDef } from '../content/types.ts';
import type { ActionState } from './action-types.ts';
import { blowKind } from './death-lesson.ts';
import { sameFloor } from './floors.ts';
import type { MonsterState, PlayerState, World } from './types.ts';

export interface HeavyBlow {
  readonly skill: SkillDef;
  readonly progress: number;
  readonly radius: number;
  readonly reached: boolean;
}

export function heavyRadius(skill: SkillDef): number | null {
  return blowKind(skill) === 'crush' && skill.delivery.type === 'nova' ? skill.delivery.radius : null;
}

export function heavyBlowOf(world: World, monster: MonsterState, hero: PlayerState = world.player): HeavyBlow | null {
  const action: ActionState | null = monster.action;
  if (!monster.alive || !hero.alive || monster.def.boss === null || world.runTrial?.wardenId === monster.id) return null;
  if (action === null || action.phase !== 'windup') return null;
  const ring: number | null = heavyRadius(action.skill);
  if (ring === null) return null;
  const radius: number = ring + hero.radius;
  return {
    skill: action.skill,
    progress: action.windup > 0 ? Math.min(1, Math.max(0, 1 - action.timeLeft / action.windup)) : 1,
    radius,
    reached: Math.hypot(hero.pos.x - monster.pos.x, hero.pos.z - monster.pos.z) <= radius && sameFloor(world, monster.pos, hero.pos),
  };
}
