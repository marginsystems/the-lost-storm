import { ownerFinish } from './encounter-finish.ts';
import { SKILL_FINISHES } from '../../sim/content/encounter-looks.ts';
import type { Scene } from 'three';
import { Color, Group, Mesh } from 'three';
import type { ProjectileDelivery } from '../../sim/content/types.ts';
import type { VfxBody, VfxImpact } from '../../sim/content/vfx-types.ts';
import type { Vec2 } from '../../sim/math.ts';
import { directionOf, facingOf } from '../../sim/math.ts';
import { isSolid as isWall } from '../../sim/nav/grid.ts';
import { flightSpeed } from '../../sim/world/flight.ts';
import { sameFloor } from '../../sim/world/floors.ts';
import { SKILLS } from '../../sim/world/skills.ts';
import type { ProjectileState, World, WorldEvent } from '../../sim/world/types.ts';
import { disposeObject } from './effect-shapes.ts';
import type { EffectKit } from './effect-kit.ts';
import { KIT } from './effect-kit.ts';
import { beatWings, firebirdMesh } from './firebird.ts';
import type { GhostWaves } from './ghost-wave.ts';
import type { BurstOptions } from './particles.ts';
import { quarterHand } from './quarter-hand.ts';
import type { ShotTail, TailTone } from './shot-bodies.ts';
import { isSolid, shotTail, solidShot, TAIL_LOOKS } from './shot-bodies.ts';
import { floorUp, glideFloor, liftHere } from './terrain-lift.ts';

export const PROJECTILE_VIEWS = {
  height: 1.25,
  slimFrom: 0.35,
  dimFrom: 0.62,
  bodyRadius: 0.42,
  bodyRadiusMax: 1.9,
  gatherReach: 0.9,
  gatherFrom: 0.5,
  fadeReach: 1.6,
  fadeTo: 0.35,
  tailSeconds: 0.15,
  tailMax: 3.4,
  tailMin: 0.25,
  tumble: 9,
  lob: 0.55,
  fallFrom: 0.72,
  fallTo: 0.3,
  vivid: 1.25,
  vividLightness: 0.6,
  hotShare: 0.55,
  coolShare: 0.45,
  hitSparks: 20,
  missSparks: 8,
  hitRing: 1.6,
  hitRingTime: 0.24,
  hitLight: 55,
  hitLightHeight: 1.6,
  flightMotes: 2,
  firebirdScale: 1.18,
  firebirdWingSpan: 0.72,
  firebirdPitch: 0.08,
} as const;

const END_SPRAY: Partial<BurstOptions> = { speed: { min: 2, max: 9 }, lift: { min: -1, max: 5 }, life: { min: 0.2, max: 0.5 }, size: { min: 0.3, max: 0.8 } };
const FLIGHT_SPRAY: Partial<BurstOptions> = { speed: { min: 0, max: 1.2 }, lift: { min: -0.6, max: 0.8 }, life: { min: 0.12, max: 0.32 }, size: { min: 0.3, max: 0.7 }, gravity: 0, jitter: 0.25 };

const EMBER_HOT: Color = new Color(0xffd89a);
const EMBER_COOL: Color = new Color(0xa81e06);
const PALE: Color = new Color(0xffffff);
const STREAK: Color = new Color(0xb7b2a8);

export function shotGirth(light: number): number {
  return PROJECTILE_VIEWS.slimFrom + (1 - PROJECTILE_VIEWS.slimFrom) * Math.min(1, light);
}

export function shotGlow(light: number): number {
  return PROJECTILE_VIEWS.dimFrom + (1 - PROJECTILE_VIEWS.dimFrom) * Math.min(1, light);
}

export type ShotEnd = 'body' | 'wall' | 'air';

export function impactOfEnd(impact: VfxImpact, end: ShotEnd, body: VfxBody): VfxImpact {
  if (end === 'air') return { sparks: impact.sparks * KIT.impactMiss, flash: impact.flash * KIT.impactMiss };
  return end === 'body' && isSolid(body) ? { ...impact, sparks: 0 } : impact;
}

export function endOf(world: World, at: Vec2, facing: number, hit: boolean): ShotEnd {
  if (!hit) return 'air';
  const along: Vec2 = directionOf(facing);
  const before: Vec2 = { x: at.x - along.x * SKILLS.projectileStep, z: at.z - along.z * SKILLS.projectileStep };
  return isWall(world.grid, at.x, at.z) || !sameFloor(world, before, at) ? 'wall' : 'body';
}

function smooth(t: number): number {
  const clamped: number = Math.min(1, Math.max(0, t));
  return clamped * clamped * (3 - 2 * clamped);
}

export interface ShotPose {
  readonly size: number;
  readonly show: number;
  readonly tail: number;
  readonly drop: number;
}

export function shotPose(delivery: ProjectileDelivery, distanceLeft: number, solid: boolean, lobbed: boolean): ShotPose {
  const views = PROJECTILE_VIEWS;
  const flown: number = Math.max(0, delivery.range - distanceLeft);
  const share: number = delivery.range > 0 ? Math.min(1, flown / delivery.range) : 1;
  const gathered: number = views.gatherFrom + (1 - views.gatherFrom) * smooth(flown / views.gatherReach);
  const leaving: number = solid ? 1 : views.fadeTo + (1 - views.fadeTo) * smooth(distanceLeft / views.fadeReach);
  const falling: number = solid ? (views.height - views.fallTo) * smooth((share - views.fallFrom) / (1 - views.fallFrom)) : 0;
  return {
    size: gathered,
    show: gathered * leaving,
    tail: Math.min(views.tailMax, flown + views.tailMin, views.tailMin + flightSpeed(delivery, distanceLeft) * views.tailSeconds),
    drop: falling - (lobbed ? views.lob * 4 * share * (1 - share) : 0),
  };
}

export interface ShotTint {
  readonly core: Color;
  readonly glow: Color;
}

function vivid(color: Color): Color {
  const tone: { h: number; s: number; l: number } = { h: 0, s: 0, l: 0 };
  color.getHSL(tone);
  return new Color().setHSL(tone.h, Math.min(1, tone.s * PROJECTILE_VIEWS.vivid), Math.min(PROJECTILE_VIEWS.vividLightness, tone.l));
}

export function tailTone(body: VfxBody, color: Color, tint: ShotTint | null, light: number): TailTone {
  const views = PROJECTILE_VIEWS;
  if (tint !== null) return { color: tint.glow.clone(), hot: tint.core.clone(), cool: tint.glow.clone().multiplyScalar(views.coolShare) };
  if (isSolid(body)) {
    const streak: Color = STREAK.clone().lerp(color, views.hotShare).multiplyScalar(shotGlow(light));
    return { color: streak, hot: streak, cool: streak };
  }
  const own: Color = vivid(color).multiplyScalar(shotGlow(light));
  if (body === 'ember') return { color: own, hot: EMBER_HOT, cool: EMBER_COOL };
  return { color: own, hot: own.clone().lerp(PALE, views.hotShare), cool: own.clone().multiplyScalar(views.coolShare) };
}

export interface ProjectileViewDeps {
  readonly scene: Scene;
  readonly kit: EffectKit;
  readonly waves: GhostWaves;
  readonly spray: (x: number, y: number, z: number, color: Color, count: number, overrides: Partial<BurstOptions>) => void;
  readonly ring: (x: number, z: number, radius: number, color: Color, duration: number) => void;
  readonly flashLight: (x: number, y: number, z: number, color: Color, intensity: number) => void;
  readonly colorOf: (hex: string) => Color;
  readonly tintOf: (projectileId: number) => ShotTint | null;
}

export interface ProjectileViews {
  spawn(projectile: ProjectileState, world?: World): void;
  end(event: Extract<WorldEvent, { type: 'projectile_end' }>, world: World): void;
  update(dt: number, world: World): void;
  clear(): void;
}

interface ProjectileView {
  readonly mesh: Mesh | Group;
  readonly solid: Mesh | null;
  readonly tail: ShotTail | null;
  readonly body: VfxBody;
  readonly size: number;
  readonly color: Color;
}

function bare(mesh: Mesh, body: VfxBody, color: Color): ProjectileView {
  return { mesh, solid: null, tail: null, body, size: 1, color };
}

function birdOf(light: number): Mesh {
  const bird: Mesh = firebirdMesh();
  bird.scale.setScalar(PROJECTILE_VIEWS.firebirdScale * shotGirth(light));
  bird.rotation.x = PROJECTILE_VIEWS.firebirdPitch;
  return bird;
}

function bodied(projectile: ProjectileState, body: VfxBody, color: Color, tint: ShotTint | null): ProjectileView {
  const delivery = projectile.skill.delivery;
  const size: number = delivery.type === 'projectile' ? Math.min(PROJECTILE_VIEWS.bodyRadiusMax, delivery.radius / PROJECTILE_VIEWS.bodyRadius) : 1;
  const root: Group = new Group();
  const tail: ShotTail = shotTail(tint === null ? TAIL_LOOKS[body] : TAIL_LOOKS.comet, tailTone(body, color, tint, projectile.skill.vfx.light), size);
  root.add(tail.mesh);
  const solid: Mesh | null = isSolid(body) ? solidShot(body, color) : null;
  if (solid !== null) root.add(solid);
  return { mesh: root, solid, tail, body, size, color };
}

export function createProjectileViews(deps: ProjectileViewDeps): ProjectileViews {
  const { scene, kit, waves, spray, ring, flashLight, colorOf, tintOf } = deps;
  const views: Map<number, ProjectileView> = new Map<number, ProjectileView>();
  const flights: Map<number, number> = new Map<number, number>();

  const viewOf = (projectile: ProjectileState, world?: World): ProjectileView | null => {
    const vfx = projectile.skill.vfx;
    if (vfx.lightning !== null || vfx.wave !== null) return null;
    const existing: ProjectileView | undefined = views.get(projectile.id);
    if (existing !== undefined) return existing;
    const tint: ShotTint | null = tintOf(projectile.id);
    const color: Color = tint?.glow ?? colorOf(vfx.color);
    const hand: boolean = SKILL_FINISHES.get(projectile.skill.id)?.clockHand === true || (projectile.team === 'monster' && ownerFinish(world, projectile.ownerId)?.clockHand === true);
    const view: ProjectileView = hand ? bare(quarterHand(color), vfx.body, color) : vfx.style === 'firebird' ? bare(birdOf(vfx.light), vfx.body, color) : bodied(projectile, vfx.body, color, tint);
    view.mesh.rotation.y = facingOf(projectile.direction);
    scene.add(view.mesh);
    views.set(projectile.id, view);
    return view;
  };

  const fly = (view: ProjectileView, tail: ShotTail, projectile: ProjectileState, time: number, dt: number): number => {
    const delivery = projectile.skill.delivery;
    if (delivery.type !== 'projectile') return 0;
    const lobbed: boolean = view.body === 'stone' || view.body === 'bone';
    const pose: ShotPose = shotPose(delivery, projectile.distanceLeft, view.solid !== null, lobbed);
    tail.pose(pose.tail, pose.show, time);
    if (view.solid === null) return pose.drop;
    view.solid.scale.setScalar(pose.size * view.size);
    const turn: number = dt * PROJECTILE_VIEWS.tumble * (flightSpeed(delivery, projectile.distanceLeft) / Math.max(1, delivery.speed));
    if (lobbed) view.solid.rotation.x += turn;
    else view.solid.rotation.z += turn;
    return pose.drop;
  };

  return {
    spawn(projectile: ProjectileState, world?: World): void {
      viewOf(projectile, world);
      const look = projectile.skill.vfx.wave;
      const delivery = projectile.skill.delivery;
      if (look === null || delivery.type !== 'projectile' || (projectile.echo && look.ripples.length > 0)) return;
      const water = projectile.skill.vfx.water;
      waves.launch(projectile.id, projectile.ownerId, projectile.from, projectile.direction, look, colorOf(projectile.skill.vfx.color), delivery.speed, delivery.range + SKILLS.projectileOrigin, water === null ? null : { foam: colorOf(water.foam), power: projectile.skill.spent });
    },
    end(event: Extract<WorldEvent, { type: 'projectile_end' }>, world: World): void {
      const view: ProjectileView | undefined = views.get(event.id);
      const color: Color = view?.color ?? colorOf(event.skill.vfx.color);
      if (view !== undefined) {
        disposeObject(view.mesh);
        views.delete(event.id);
      }
      flights.delete(event.id);
      kit.drop(event.id);
      if (event.skill.vfx.wave !== null) {
        waves.end(event.id, event.pos);
        return;
      }
      const impact = event.skill.vfx.impact;
      if (impact !== null) {
        kit.impact(event.pos.x, event.pos.z, color, impactOfEnd(impact, endOf(world, event.pos, view?.mesh.rotation.y ?? 0, event.hit), event.skill.vfx.body), event.skill.vfx.light * (event.hit ? 1 : KIT.impactMiss), 0);
        return;
      }
      spray(event.pos.x, PROJECTILE_VIEWS.height, event.pos.z, color, event.hit ? PROJECTILE_VIEWS.hitSparks : PROJECTILE_VIEWS.missSparks, END_SPRAY);
      if (!event.hit) return;
      ring(event.pos.x, event.pos.z, PROJECTILE_VIEWS.hitRing, color, PROJECTILE_VIEWS.hitRingTime);
      flashLight(event.pos.x, PROJECTILE_VIEWS.hitLightHeight, event.pos.z, color, PROJECTILE_VIEWS.hitLight);
    },
    update(dt: number, world: World): void {
      for (const projectile of world.projectiles) {
        const vfx = projectile.skill.vfx;
        if (vfx.wave !== null) {
          waves.carry(projectile.id, projectile.pos);
          continue;
        }
        const flight: number = glideFloor(flights.get(projectile.id), projectile.pos.x, projectile.pos.z, dt);
        flights.set(projectile.id, flight);
        const flying: number = PROJECTILE_VIEWS.height + flight - liftHere(projectile.pos.x, projectile.pos.z);
        if (vfx.lightning !== null) {
          kit.carry(projectile.id, projectile.pos.x, flying, projectile.pos.z, projectile.direction.x, projectile.direction.z, colorOf(vfx.color), vfx.lightning, vfx.trail, vfx.linger, dt);
          continue;
        }
        const view: ProjectileView | null = viewOf(projectile, world);
        if (view === null) continue;
        const drop: number = view.tail === null ? 0 : fly(view, view.tail, projectile, world.time, dt);
        view.mesh.position.set(projectile.pos.x, floorUp(projectile.pos.x, flying - drop, projectile.pos.z), projectile.pos.z);
        if (vfx.style === 'firebird' && view.mesh instanceof Mesh) {
          beatWings(view.mesh, world.time, projectile.id);
          const side: number = projectile.id % 2 === 0 ? 1 : -1;
          const rx: number = projectile.direction.z * side * PROJECTILE_VIEWS.firebirdWingSpan;
          const rz: number = -projectile.direction.x * side * PROJECTILE_VIEWS.firebirdWingSpan;
          spray(projectile.pos.x + rx, flying, projectile.pos.z + rz, view.color, 1, FLIGHT_SPRAY);
        }
        if (vfx.trail > 0) kit.carry(projectile.id, projectile.pos.x, flying, projectile.pos.z, projectile.direction.x, projectile.direction.z, view.color, null, vfx.trail, vfx.linger, dt);
        else spray(projectile.pos.x, flying, projectile.pos.z, view.color, PROJECTILE_VIEWS.flightMotes, FLIGHT_SPRAY);
      }
    },
    clear(): void {
      for (const view of views.values()) disposeObject(view.mesh);
      views.clear();
      flights.clear();
    },
  };
}
