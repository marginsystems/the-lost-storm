import { Color, Group, type Mesh, type Scene, type Vector3 } from 'three';
import { MONSTER_FINISHES } from '../../sim/content/encounter-looks.ts';
import { facingOf } from '../../sim/math.ts';
import { SKILLS } from '../../sim/world/skills.ts';
import type { MonsterState, ProjectileState, World, WorldEvent } from '../../sim/world/types.ts';
import { disposeObject, orbHalo } from './effect-shapes.ts';
import { HAND_JEWEL, quarterHand } from './quarter-hand.ts';
import type { SkillBounceLight } from './skill-lights.ts';
import { liftHere } from './terrain-lift.ts';

const CLOCK_CAST = {
  needle: 0.51,
  turn: Math.PI * 0.66,
  ahead: 0.17,
  glow: 0.32,
  charge: 0.56,
  bounce: 3.1,
  radius: 3.6,
  travel: 2.7,
  grow: 1.1,
  sweep: 5.8,
  bank: 0.33,
  fade: 1.15,
  streak: 0.81,
  falloff: 0.36,
  flightRadius: 3.2,
  flightBounce: 3.85,
} as const;

export type CastPalm = (owner: number) => Vector3 | null;

interface ArmedHand {
  readonly skill: string;
  readonly root: Group;
  readonly needle: Mesh;
  readonly glow: ReturnType<typeof orbHalo>;
}

export interface ClockCasts {
  start(monster: MonsterState, event: Extract<WorldEvent, { type: 'skill_start' }>): boolean;
  update(world: World, flights?: readonly SkillBounceLight[]): readonly SkillBounceLight[];
  release(event: Extract<WorldEvent, { type: 'skill_impact' }>): Vector3 | null;
  clear(): void;
}

function smooth(value: number): number {
  const t: number = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
}

export function leavePalm(mesh: Mesh | Group, shot: ProjectileState, palm: Vector3): void {
  const delivery = shot.skill.delivery;
  if (delivery.type !== 'projectile') return;
  const distance: number = Math.max(0, delivery.range - shot.distanceLeft);
  mesh.scale.setScalar(CLOCK_CAST.needle + (1 - CLOCK_CAST.needle) * smooth(distance / CLOCK_CAST.grow));
  if (distance >= CLOCK_CAST.travel) return;
  const held: number = 1 - smooth(distance / CLOCK_CAST.travel);
  const ahead: number = SKILLS.projectileOrigin - CLOCK_CAST.ahead;
  mesh.position.x += held * (palm.x - shot.from.x - shot.direction.x * ahead);
  mesh.position.z += held * (palm.z - shot.from.z - shot.direction.z * ahead);
  mesh.position.y += held * (palm.y - mesh.position.y);
}

export function lightClockHand(mesh: Mesh | Group, shot: ProjectileState, still: boolean): SkillBounceLight {
  const { direction, distanceLeft, skill } = shot;
  const distance: number = skill.delivery.type === 'projectile' ? Math.max(0, skill.delivery.range - distanceLeft) : 0;
  const arc: number = Math.min(1, distance / CLOCK_CAST.sweep);
  mesh.rotation.z = still ? 0 : CLOCK_CAST.bank * Math.sin(arc * Math.PI);
  const along: number = HAND_JEWEL * mesh.scale.z;
  const length: number = CLOCK_CAST.streak * mesh.scale.z;
  const { x, y, z } = mesh.position;
  const reach: number = smooth(distance / CLOCK_CAST.travel);
  const power: number = CLOCK_CAST.bounce + (CLOCK_CAST.flightBounce - CLOCK_CAST.bounce) * reach;
  return {
    x: x + direction.x * along, y, z: z + direction.z * along,
    radius: CLOCK_CAST.radius + (CLOCK_CAST.flightRadius - CLOCK_CAST.radius) * reach,
    strength: power * smooth(distanceLeft / CLOCK_CAST.fade),
    color: skill.vfx.color,
    tail: { dx: -direction.x * length, dy: 0, dz: -direction.z * length, share: CLOCK_CAST.falloff },
  };
}

export function createClockCasts(scene: Scene, palmOf: CastPalm, reduced: () => boolean): ClockCasts {
  const active: Map<number, ArmedHand> = new Map();
  const lights: SkillBounceLight[] = [];
  const remove = (owner: number): void => {
    const hand = active.get(owner);
    if (hand !== undefined) disposeObject(hand.root);
    active.delete(owner);
  };
  return {
    start(monster: MonsterState, event: Extract<WorldEvent, { type: 'skill_start' }>): boolean {
      if (event.skill.delivery.type !== 'projectile' || MONSTER_FINISHES.get(monster.def.id)?.clockHand !== true || palmOf(monster.id) === null) return false;
      remove(monster.id);
      const color: Color = new Color(event.skill.vfx.color);
      const root: Group = new Group();
      const needle: Mesh = quarterHand(color);
      const glow = orbHalo(color);
      root.add(needle, glow);
      root.visible = false;
      scene.add(root);
      active.set(monster.id, { skill: event.skill.id, root, needle, glow });
      return true;
    },
    update(world: World, flights?: readonly SkillBounceLight[]): readonly SkillBounceLight[] {
      lights.length = 0;
      for (const [owner, hand] of active) {
        const monster = world.monsters.find((candidate: MonsterState): boolean => candidate.id === owner);
        const action = monster?.action ?? null;
        if (monster?.alive !== true || action === null || action.phase !== 'windup' || action.skill.id !== hand.skill) {
          remove(owner);
          continue;
        }
        const { root, needle, glow } = hand;
        const palm = palmOf(owner);
        root.visible = palm !== null;
        if (palm === null) continue;
        const t: number = smooth(1 - action.timeLeft / Math.max(action.windup, Number.EPSILON));
        const lit: number = t * t;
        root.position.copy(palm);
        root.rotation.y = facingOf(action.direction);
        needle.rotation.y = reduced() ? 0 : CLOCK_CAST.turn * (1 - t);
        needle.position.z = CLOCK_CAST.ahead * t;
        needle.scale.setScalar(CLOCK_CAST.needle * t);
        glow.scale.setScalar(CLOCK_CAST.glow * t);
        const strength = glow.material.uniforms['uStrength'];
        if (strength !== undefined) strength.value = CLOCK_CAST.charge * lit;
        lights.push({ x: palm.x, y: palm.y, z: palm.z, strength: CLOCK_CAST.bounce * lit, color: action.skill.vfx.color, radius: CLOCK_CAST.radius });
      }
      if (flights !== undefined) for (const flight of flights) lights.push(flight);
      return lights;
    },
    release(event: Extract<WorldEvent, { type: 'skill_impact' }>): Vector3 | null {
      if (event.echo || active.get(event.actorId)?.skill !== event.skill.id) return null;
      remove(event.actorId);
      const palm = palmOf(event.actorId);
      if (palm === null) return null;
      const release = palm.clone();
      release.y -= liftHere(palm.x, palm.z);
      return release;
    },
    clear(): void {
      for (const owner of active.keys()) remove(owner);
      lights.length = 0;
    },
  };
}
