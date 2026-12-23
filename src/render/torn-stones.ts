import type { Color, Mesh, Scene } from 'three';
import { Group } from 'three';
import type { ProjectileDelivery, SkillDef } from '../../sim/content/types.ts';
import type { VfxBody } from '../../sim/content/vfx-types.ts';
import type { ReadonlyVec2, Vec2 } from '../../sim/math.ts';
import { DEGREES_TO_RADIANS, facingOf, rotate } from '../../sim/math.ts';
import type { ActionState } from '../../sim/world/action-types.ts';
import { SKILLS } from '../../sim/world/skills.ts';
import type { MonsterState, World } from '../../sim/world/types.ts';
import { disposeObject } from './effect-shapes.ts';
import type { SolidBody } from './shot-bodies.ts';
import { noseOf, solidShot } from './shot-bodies.ts';
import type { ShotLanding } from './shot-dust.ts';
import { floorUp } from './terrain-lift.ts';

export const TORN_STONES = {
  from: 0.06,
  to: 0.84,
  deep: 1.15,
  out: 0.22,
  over: 0.2,
  turn: 2.6,
  sway: 0.03,
  swayRate: 5.2,
  gravity: 15,
  rest: 0.6,
} as const;

function tornBody(body: VfxBody): body is 'stone' | 'bone' {
  return body === 'stone' || body === 'bone';
}

export interface TornVolley {
  readonly body: SolidBody;
  readonly delivery: ProjectileDelivery;
}

export function tornVolley({ delivery, vfx }: Pick<SkillDef, 'delivery' | 'vfx'>): TornVolley | null {
  return delivery.type === 'projectile' && delivery.interval <= 0 && tornBody(vfx.body) ? { body: vfx.body, delivery } : null;
}

export function volleyAims({ count, spreadDegrees }: Pick<ProjectileDelivery, 'count' | 'spreadDegrees'>, direction: ReadonlyVec2): Vec2[] {
  const thrown: number = Math.max(1, Math.round(count));
  return Array.from({ length: thrown }, (_: unknown, index: number): Vec2 => rotate(direction, thrown === 1 ? 0 : (index - (thrown - 1) / 2) * spreadDegrees * DEGREES_TO_RADIANS));
}

export interface TornPose {
  readonly up: number;
  readonly ahead: number;
  readonly turn: number;
}

export function tornPose(share: number, height: number, depth: number, sway: number): TornPose {
  const torn = TORN_STONES;
  const t: number = Math.min(1, Math.max(0, (share - torn.from) / (torn.to - torn.from)));
  const risen: number = t * t * (3 - 2 * t);
  const settled: number = Math.max(0, 1 - Math.min(1, share));
  return {
    up: -depth + (height + depth) * risen + torn.over * t * Math.sin(Math.PI * t) + sway * risen * Math.min(1, settled / (1 - torn.to)),
    ahead: SKILLS.projectileOrigin + torn.out * (1 - risen),
    turn: -torn.turn * settled,
  };
}

export interface TornStoneDeps {
  readonly scene: Scene;
  readonly height: number;
  readonly sizeOf: (delivery: ProjectileDelivery) => number;
  readonly colorOf: (hex: string) => Color;
  readonly landed: (shot: ShotLanding) => void;
  readonly still: () => boolean;
}

export interface TornStones {
  update(dt: number, world: World): void;
  clear(): void;
  readonly held: number;
  readonly falling: number;
}

interface Stone {
  readonly root: Group;
  readonly solid: Mesh;
  readonly body: SolidBody;
  readonly size: number;
  x: number;
  z: number;
  up: number;
  aim: ReadonlyVec2;
}

interface Holding {
  readonly action: ActionState;
  readonly volley: TornVolley;
  readonly stones: readonly Stone[];
  broke: boolean;
}

interface Falling {
  readonly stone: Stone;
  speed: number;
}

export function createTornStones({ scene, height, sizeOf, colorOf, landed, still }: TornStoneDeps): TornStones {
  const holdings: Map<number, Holding> = new Map<number, Holding>();
  let falling: Falling[] = [];

  const stoneOf = (volley: TornVolley, color: Color, aim: ReadonlyVec2): Stone => {
    const root: Group = new Group();
    const solid: Mesh = solidShot(volley.body, color);
    const size: number = sizeOf(volley.delivery);
    solid.scale.setScalar(size);
    root.add(solid);
    root.visible = false;
    scene.add(root);
    return { root, solid, body: volley.body, size, x: 0, z: 0, up: 0, aim };
  };

  const place = (stone: Stone): void => {
    stone.root.position.set(stone.x, floorUp(stone.x, stone.up, stone.z), stone.z);
  };

  const holdingOf = (monster: MonsterState, action: ActionState): Holding | null => {
    const known: Holding | undefined = holdings.get(monster.id);
    if (known?.action === action) return known;
    const volley: TornVolley | null = tornVolley(action.skill);
    if (volley === null) return null;
    const color: Color = colorOf(action.skill.vfx.color);
    const stones: Stone[] = volleyAims(volley.delivery, action.direction).map((aim: Vec2): Stone => stoneOf(volley, color, aim));
    const holding: Holding = { action, volley, stones, broke: false };
    holdings.set(monster.id, holding);
    return holding;
  };

  const drop = ({ stones }: Holding): void => {
    for (const stone of stones) {
      if (stone.root.visible) falling.push({ stone, speed: 0 });
      else disposeObject(stone.root);
    }
  };

  const hold = (monster: MonsterState, holding: Holding, time: number): void => {
    const { action, volley, stones } = holding;
    const share: number = action.windup > 0 ? action.elapsed / action.windup : 1;
    const aims: readonly Vec2[] = volleyAims(volley.delivery, action.direction);
    for (const [index, stone] of stones.entries()) {
      stone.aim = aims[index] ?? stone.aim;
      const sway: number = still() ? 0 : TORN_STONES.sway * Math.sin(time * TORN_STONES.swayRate + index * 2);
      const pose: TornPose = tornPose(share, height, noseOf(stone.body) * stone.size * TORN_STONES.deep, sway);
      stone.x = monster.pos.x + stone.aim.x * pose.ahead;
      stone.z = monster.pos.z + stone.aim.z * pose.ahead;
      stone.up = pose.up;
      stone.root.rotation.y = facingOf(stone.aim);
      stone.solid.rotation.x = pose.turn;
      stone.root.visible = share > TORN_STONES.from;
      place(stone);
      if (stone.root.visible && !holding.broke) landed({ body: stone.body, landing: 'floor', x: stone.x, up: 0, z: stone.z, direction: stone.aim });
    }
    holding.broke ||= share > TORN_STONES.from;
  };

  const release = (monsterId: number, holding: Holding, thrown: boolean): void => {
    holdings.delete(monsterId);
    if (thrown) for (const stone of holding.stones) disposeObject(stone.root);
    else drop(holding);
  };

  const fall = (one: Falling, dt: number): boolean => {
    const { stone } = one;
    one.speed += TORN_STONES.gravity * dt;
    stone.up -= one.speed * dt;
    stone.solid.rotation.x += TORN_STONES.turn * dt;
    place(stone);
    if (stone.up > noseOf(stone.body) * stone.size * TORN_STONES.rest) return true;
    landed({ body: stone.body, landing: 'floor', x: stone.x, up: 0, z: stone.z, direction: stone.aim });
    disposeObject(stone.root);
    return false;
  };

  return {
    get held(): number {
      return holdings.size;
    },
    get falling(): number {
      return falling.length;
    },
    update(dt: number, world: World): void {
      const winding: Set<number> = new Set<number>();
      for (const monster of world.monsters) {
        const { action } = monster;
        if (monster.life <= 0 || action?.phase !== 'windup') continue;
        const last: Holding | undefined = holdings.get(monster.id);
        if (last !== undefined && last.action !== action) release(monster.id, last, last.action.phase !== 'windup');
        const holding: Holding | null = holdingOf(monster, action);
        if (holding === null) continue;
        winding.add(monster.id);
        hold(monster, holding, world.time);
      }
      for (const [id, holding] of holdings) if (!winding.has(id)) release(id, holding, holding.action.phase !== 'windup');
      falling = falling.filter((one: Falling): boolean => fall(one, dt));
    },
    clear(): void {
      for (const { stones } of holdings.values()) for (const stone of stones) disposeObject(stone.root);
      for (const { stone } of falling) disposeObject(stone.root);
      holdings.clear();
      falling = [];
    },
  };
}
