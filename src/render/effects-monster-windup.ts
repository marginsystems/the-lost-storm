import type { Color } from 'three';
import { MONSTER_FINISHES } from '../../sim/content/encounter-looks.ts';
import type { Delivery, SkillDef } from '../../sim/content/types.ts';
import type { MonsterState, World, WorldEvent } from '../../sim/world/types.ts';
import { TELEGRAPH } from './effects-palette.ts';
import type { FightLight } from './fight-light.ts';
import type { ClockCasts } from './clock-cast.ts';
import type { BurstOptions } from './particles.ts';
import type { ReviveTethers } from './revive-tether.ts';
import type { Telegraphs } from './telegraphs.ts';
import { tornVolley } from './torn-stones.ts';

export interface MonsterWindupKit {
  readonly fightLight: FightLight;
  readonly clock?: ClockCasts;
  readonly tethers: ReviveTethers;
  readonly telegraphs: Telegraphs;
  readonly spray: (x: number, y: number, z: number, color: Color, count: number, overrides: Partial<BurstOptions>) => void;
  readonly colorOf: (hex: string) => Color;
}

export type MonsterWindup = (event: Extract<WorldEvent, { type: 'skill_start' }>, monster: MonsterState, world: World) => void;

export function landsAhead(skill: SkillDef): boolean {
  const delivery = skill.delivery;
  return skill.leap !== null || delivery.type === 'blink' || (delivery.type === 'area' && delivery.anchor === 'ground' && delivery.length === 0);
}

export function createMonsterWindup({ fightLight, tethers, telegraphs, spray, colorOf, clock }: MonsterWindupKit): MonsterWindup {
  return (event: Extract<WorldEvent, { type: 'skill_start' }>, monster: MonsterState, world: World): void => {
    const delivery: Delivery = event.skill.delivery;
    const type: Delivery['type'] = delivery.type;
    const casts: boolean = type === 'projectile' || type === 'mark' || type === 'field' || type === 'revive';
    const rows: boolean = delivery.type === 'mark' && delivery.count > 1;
    const lands: { readonly x: number; readonly z: number } = landsAhead(event.skill) || type === 'field' || rows ? (monster.action?.target ?? monster.pos) : monster.pos;
    const warning: Color = delivery.type === 'nova' && delivery.side === 'allies' ? colorOf(event.skill.vfx.color) : TELEGRAPH;
    if (!MONSTER_FINISHES.has(monster.def.id) || (!landsAhead(event.skill) && type !== 'field')) fightLight.windup(monster, event.skill, event.windup, world);
    if (type === 'revive') tethers.start(monster, event.skill, world);
    if (!casts || type === 'projectile' || type === 'field' || rows) telegraphs.start(monster.id, 'actor', lands, event.direction, event.skill, event.windup, warning, event.skill.leap?.lane === true ? Math.hypot(lands.x - monster.pos.x, lands.z - monster.pos.z) : 0, world);
    if (type === 'projectile' && clock?.start(monster, event) === true) return;
    if (casts && tornVolley(event.skill) === null) spray(monster.pos.x + event.direction.x * 0.6, 1.7, monster.pos.z + event.direction.z * 0.6, colorOf(event.skill.vfx.color), 16, { speed: { min: 0.3, max: 1.6 }, lift: { min: 0.3, max: 2.2 }, life: { min: 0.3, max: event.windup + 0.1 }, gravity: -1, size: { min: 0.25, max: 0.55 } });
  };
}
