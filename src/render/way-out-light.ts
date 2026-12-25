import { Color, Group } from 'three';
import type { Object3D } from 'three';
import type { ReadonlyVec2, Vec2 } from '../../sim/math.ts';
import { facingOf } from '../../sim/math.ts';
import type { HeavyBlow } from '../../sim/world/heavy-blow.ts';
import { heavyBlowOf } from '../../sim/world/heavy-blow.ts';
import type { World } from '../../sim/world/types.ts';
import { steadyWayOut } from '../../sim/world/way-out.ts';
import type { Spring } from '../hud/character-spring.ts';
import { springTo, stepSpring } from '../hud/character-spring.ts';
import type { GroundLight, GroundLightLook } from './ground-light.ts';
import { createGroundLight } from './ground-light.ts';
import { floorUp } from './terrain-lift.ts';

interface WayOutLook {
  readonly color: number;
  readonly strength: number;
  readonly from: number;
  readonly fade: number;
  readonly longest: number;
  readonly halfWidth: number;
  readonly lane: GroundLightLook;
  readonly laneShare: number;
  readonly step: GroundLightLook;
  readonly stepRadius: number;
  readonly stepArc: number;
  readonly gap: number;
  readonly pace: number;
  readonly recheck: number;
  readonly height: number;
  readonly order: number;
}

export const WAY_OUT_LOOK: WayOutLook = {
  color: 0x3df0a4,
  strength: 0.9,
  from: 1,
  fade: 1.1,
  longest: 24,
  halfWidth: 0.34,
  lane: { fill: 0.8, band: 0, width: 0.24, wobble: 0.1, grain: 0.4 },
  laneShare: 0.2,
  step: { fill: 0, band: 1.8, width: 0.07, wobble: 0.03, grain: 0.2, taper: 0.25, point: 0.62, fine: true },
  stepRadius: 1.3,
  stepArc: 1.6,
  gap: 1.7,
  pace: 7.5,
  recheck: 0.2,
  height: 0.1,
  order: 12,
};

const STEPS: number = Math.ceil(WAY_OUT_LOOK.longest / WAY_OUT_LOOK.gap);

export interface WayOutLight {
  update(dt: number, world: World): void;
  clear(): void;
}

interface Danger {
  readonly centre: ReadonlyVec2;
  readonly blow: HeavyBlow;
}

interface Laid {
  readonly object: Group;
  readonly lane: GroundLight;
  readonly steps: readonly GroundLight[];
}

function smooth(share: number): number {
  const clamped: number = Math.min(1, Math.max(0, share));
  return clamped * clamped * (3 - 2 * clamped);
}

export function stepAlong(index: number, time: number): number {
  return (index * WAY_OUT_LOOK.gap + time * WAY_OUT_LOOK.pace) % (STEPS * WAY_OUT_LOOK.gap);
}

export function stepGlow(along: number, length: number): number {
  return smooth(along / WAY_OUT_LOOK.fade) * smooth((length - along) / WAY_OUT_LOOK.fade);
}

function dangerOf(world: World): Danger | null {
  if (!world.player.alive) return null;
  for (const monster of world.monsters) {
    const blow: HeavyBlow | null = monster.def.boss === null ? null : heavyBlowOf(world, monster);
    if (blow?.reached === true) return { centre: monster.pos, blow };
  }
  return null;
}

function gapOf(from: ReadonlyVec2, to: ReadonlyVec2): number {
  return Math.hypot(to.x - from.x, to.z - from.z);
}

function lay(parent: Object3D): Laid {
  const color: Color = new Color(WAY_OUT_LOOK.color);
  const object: Group = new Group();
  const lane: GroundLight = createGroundLight(color, { kind: 'lane', halfWidth: WAY_OUT_LOOK.halfWidth, start: WAY_OUT_LOOK.from, length: WAY_OUT_LOOK.longest }, WAY_OUT_LOOK.lane);
  const steps: readonly GroundLight[] = Array.from({ length: STEPS }, (): GroundLight => createGroundLight(color, { kind: 'round', radius: WAY_OUT_LOOK.stepRadius, inner: 0, arc: WAY_OUT_LOOK.stepArc }, WAY_OUT_LOOK.step));
  for (const light of [lane, ...steps]) {
    light.mesh.rotation.z = Math.PI;
    light.mesh.renderOrder = WAY_OUT_LOOK.order;
    object.add(light.mesh);
  }
  parent.add(object);
  return { object, lane, steps };
}

export function createWayOutLight(parent: Object3D, still: () => boolean): WayOutLight {
  const level: Spring = { value: 0, velocity: 0, target: 0 };
  let laid: Laid | null = null;
  let end: Vec2 | null = null;
  let open: boolean = false;
  let sinceCheck: number = WAY_OUT_LOOK.recheck;
  let time: number = 0;

  const clear = (): void => {
    if (laid !== null) {
      for (const light of [laid.lane, ...laid.steps]) light.dispose();
      laid.object.removeFromParent();
    }
    laid = null;
    end = null;
    open = false;
    level.value = 0;
    level.velocity = 0;
    springTo(level, 0);
  };

  const pose = (shown: Laid, to: ReadonlyVec2, from: ReadonlyVec2): void => {
    const length: number = Math.min(WAY_OUT_LOOK.longest, gapOf(from, to));
    shown.object.position.set(from.x, floorUp(from.x, WAY_OUT_LOOK.height, from.z), from.z);
    if (length > WAY_OUT_LOOK.from) shown.object.rotation.y = facingOf({ x: to.x - from.x, z: to.z - from.z });
    const strength: number = Math.max(0, level.value) * WAY_OUT_LOOK.strength;
    const moving: number = still() ? 0 : time;
    shown.lane.front(Math.max(0, length - WAY_OUT_LOOK.from) / WAY_OUT_LOOK.longest);
    shown.lane.pose(strength * WAY_OUT_LOOK.laneShare, moving);
    shown.steps.forEach((light: GroundLight, index: number): void => {
      const along: number = stepAlong(index, moving);
      const glow: number = strength * stepGlow(along, length);
      light.mesh.position.z = along - WAY_OUT_LOOK.stepRadius;
      light.mesh.visible = glow > 0;
      light.pose(glow, moving);
    });
  };

  return {
    clear,
    update(dt: number, world: World): void {
      const danger: Danger | null = dangerOf(world);
      if (danger === null && laid === null) {
        sinceCheck = WAY_OUT_LOOK.recheck;
        return;
      }
      time += dt;
      sinceCheck += dt;
      if (danger !== null && sinceCheck >= WAY_OUT_LOOK.recheck) {
        sinceCheck = 0;
        const next: Vec2 | null = steadyWayOut(world.grid, danger.centre, danger.blow.radius, world.player.pos, end);
        open = next !== null;
        end = next ?? end;
      }
      const shows: boolean = danger !== null && open;
      springTo(level, shows ? 1 : 0);
      stepSpring(level, dt);
      if (!shows && level.value <= 0) {
        clear();
        return;
      }
      if (end === null) return;
      laid ??= lay(parent);
      pose(laid, end, world.player.pos);
    },
  };
}
