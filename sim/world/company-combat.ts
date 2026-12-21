import { rememberWeapon } from '../rl/echo-experience.ts';
import { companyOutfit } from '../company-kit.ts';
import type { SkillDef, WeaponKind } from '../content/types.ts';
import type { Vec2 } from '../math.ts';
import { directionOf, distance, facingOf } from '../math.ts';
import { lineOfSight, lineWalkable } from '../nav/grid.ts';
import { sameFloor } from './floors.ts';
import { findHero } from './heroes.ts';
import { FORMATION } from './minion-formation.ts';
import type { MinionOrder, MinionState } from './minion-types.ts';
import type { Actor, PlayerState, World } from './types.ts';

export interface Technique {
  readonly animation: string;
  readonly every: number;
  readonly windup: number;
  readonly reach: number;
  readonly arc: number;
  readonly force: number;
  readonly missile?: string;
}

export const TECHNIQUES: Readonly<Record<WeaponKind, Technique>> = {
  blade: { animation: 'attack', every: 0.68, windup: 0.14, reach: 1.7, arc: 120, force: 0.8 },
  axe: { animation: 'attack_b', every: 0.8, windup: 0.18, reach: 1.55, arc: 105, force: 1 },
  blunt: { animation: 'slam', every: 1.04, windup: 0.29, reach: 1.8, arc: 95, force: 1.25 },
  greatsword: { animation: 'sweep', every: 1.15, windup: 0.35, reach: 2.35, arc: 175, force: 1.3 },
  crossbow: { animation: 'shoot', every: 0.95, windup: 0.12, reach: 10, arc: 0, force: 1, missile: 'quarrel' },
  staff: { animation: 'cast', every: 1.1, windup: 0.3, reach: 8, arc: 0, force: 1.2, missile: 'storm_bolt' },
};

const AIM = { margin: 0.3, flight: 2, stagger: 0.48, space: 0.48, turnTime: 0.22, step: 1.8, wideStep: 4, angles: [0, 0.8, -0.8, 1.55, -1.55] } as const;

export function armCompany(world: World, fighter: MinionState, owner: PlayerState): void {
  if (fighter.companyHome === undefined) return;
  const companion = owner.company[fighter.member];
  if (companion === undefined) return;
  const override = companion.gear.weapon?.base ?? null;
  if (fighter.weaponBase === override) return;
  const base = override ?? companyOutfit(companion).weapon?.base;
  const kind = base === undefined ? null : world.content.itemBases.get(base)?.weaponKind;
  if (kind === undefined || kind === null) return;
  const style: Technique = TECHNIQUES[kind];
  const strike: SkillDef = fighter.baseAttack ?? fighter.attack;
  const missile = style.missile === undefined ? undefined : world.content.skills.get(style.missile);
  if (style.missile !== undefined && missile?.delivery.type !== 'projectile') return;
  fighter.weaponBase = override;
  fighter.baseAttack = strike;
  fighter.strikeLeft = 0;
  fighter.actionLeft = 0;
  fighter.targetId = null;
  fighter.technique = { kind, attackEvery: style.every, windup: style.windup, reach: style.reach };
  const damage = strike.damage;
  fighter.attack = {
    ...strike, cooldown: style.every, animation: style.animation, windup: style.windup, engageRange: style.reach,
    damage: { ...damage, weaponPercent: damage.weaponPercent * style.force, flatMin: damage.flatMin * style.force, flatMax: damage.flatMax * style.force },
    stagger: kind === 'blunt' ? AIM.stagger : strike.stagger,
    form: missile?.form ?? strike.form, category: missile?.category ?? strike.category,
    recovery: missile?.recovery ?? strike.recovery, vfx: missile?.vfx ?? strike.vfx,
    delivery: missile?.delivery.type === 'projectile'
      ? { ...missile.delivery, pierce: 0, range: style.reach + AIM.flight }
      : { type: 'arc', reach: style.reach + AIM.margin, arcDegrees: style.arc },
  };
  rememberWeapon(fighter.attack, kind);
}

function reposition(world: World, fighter: MinionState, target: Actor, blocked: boolean, step: number = AIM.step): MinionOrder | null {
  const owner = findHero(world, fighter.ownerId);
  if (owner === null) return null;
  const away = facingOf({ x: fighter.pos.x - target.pos.x, z: fighter.pos.z - target.pos.z });
  const side = fighter.slot % 2 === 0 ? 1 : -1;
  const gap = distance(fighter.pos, target.pos);
  for (const turn of AIM.angles) {
    const dir = directionOf(away + side * turn);
    const to: Vec2 = { x: fighter.pos.x + dir.x * step, z: fighter.pos.z + dir.z * step };
    if (distance(to, owner.pos) >= FORMATION.recall || !sameFloor(world, fighter.pos, to) || !lineWalkable(world.grid, fighter.pos, to)) continue;
    if (!lineOfSight(world.grid, to, target.pos) || (!blocked && distance(to, target.pos) <= gap)) continue;
    return { type: 'move', targetId: target.id, to, direct: true };
  }
  return null;
}

export function engageOrder(world: World, fighter: MinionState, target: Actor): MinionOrder {
  const gap: number = distance(fighter.pos, target.pos) - target.radius;
  const advance: MinionOrder = { type: 'move', to: { ...target.pos }, targetId: target.id };
  if (fighter.attack.delivery.type === 'projectile') {
    if (!lineOfSight(world.grid, fighter.pos, target.pos)) {
      return reposition(world, fighter, target, true) ?? reposition(world, fighter, target, true, AIM.wideStep) ?? { type: 'hold', facing: null };
    }
    if (gap < (fighter.technique ?? fighter.def).reach * AIM.space && fighter.cooldown > AIM.turnTime && (fighter.actionLeft ?? 0) <= 0) {
      const retreat = reposition(world, fighter, target, false);
      if (retreat !== null) return retreat;
    }
  }
  return gap <= (fighter.technique ?? fighter.def).reach ? { type: 'strike', targetId: target.id } : advance;
}
