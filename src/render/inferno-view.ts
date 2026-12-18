import type { Object3D } from 'three';
import { Color, PointLight } from 'three';
import type { AreaDelivery } from '../../sim/content/shape-types.ts';
import type { Vec2 } from '../../sim/math.ts';
import { areaOf, areaReach, stokeShare } from '../../sim/world/areas.ts';
import type { AreaState, World } from '../../sim/world/types.ts';
import { flare, hotter } from './fire-look.ts';
import type { GroundLight, GroundLightLook } from './ground-light.ts';
import { createGroundLight, GROUND_LIGHT } from './ground-light.ts';
import type { BurstOptions } from './particles.ts';
import { floorUp } from './terrain-lift.ts';

export const INFERNO_VIEW = {
  floor: { fill: 0.3, band: 0.7, width: 0.22, wobble: 0.26, grain: 1 },
  core: { share: 0.5, fill: 0.45, band: 0.3, width: 0.32, wobble: 0.32, grain: 1 },
  rim: { fill: 0, band: 1, width: 0.12, wobble: 0.36, grain: 0.8, hollow: 1 },
  floorGlow: 0.24,
  floorHotGlow: 0.06,
  coreGlow: 0.06,
  coreHotGlow: 0.14,
  rimGlow: 0.24,
  rimHotGlow: 0.34,
  floorRoll: 0.32,
  coreRoll: -0.5,
  rimRoll: 0.75,
  coreLift: 0.012,
  rimLift: 0.024,
  heatRate: 3.2,
  reachRate: 3.6,
  riseRate: 7,
  fadeRate: 4.5,
  goneBelow: 0.01,
  tongueEvery: 0.05,
  tongues: 1,
  hotTongues: 3,
  clump: 4,
  rimShare: 0.6,
  tongueHotLift: 0.9,
  emberChance: 0.45,
  hotEmbers: 2,
  pulseTongues: 2,
  hotPulseTongues: 4,
  flareTongues: 3,
  pulseLight: 6,
  hotPulseLight: 20,
  lightHeight: 1.4,
  lightRange: 12,
  lightDecay: 1.5,
  light: 9,
  hotLight: 20,
  flickerDepth: 0.16,
  flickerRate: 11,
  hot: 0xffd27a,
  hotMix: 0.45,
  deep: 0xd8340a,
  deepMix: 0.35,
  rimFrom: 0.82,
  rimSpan: 0.2,
  innerShare: 0.85,
  tongueHeight: 0.12,
  emberHeight: 0.2,
  flickerBeat: 0.37,
  flickerPhase: 1.3,
} as const;

const TONGUE: Omit<BurstOptions, 'x' | 'y' | 'z' | 'count' | 'color'> = { speed: { min: 0.1, max: 0.5 }, lift: { min: 1.8, max: 3.6 }, life: { min: 0.3, max: 0.6 }, size: { min: 0.55, max: 1.15 }, gravity: -1.5, drag: 1.6, dirX: 0, dirZ: 0, spread: Math.PI, jitter: 0.35 };
const EMBER: Omit<BurstOptions, 'x' | 'y' | 'z' | 'count' | 'color'> = { speed: { min: 0.2, max: 1 }, lift: { min: 2.2, max: 4.6 }, life: { min: 0.8, max: 1.5 }, size: { min: 0.06, max: 0.13 }, gravity: -0.6, drag: 0.7, dirX: 0, dirZ: 0, spread: Math.PI, jitter: 0.6 };

export interface InfernoKit {
  readonly spray: (x: number, y: number, z: number, color: Color, count: number, overrides: Partial<BurstOptions>) => void;
  readonly flashLight: (x: number, y: number, z: number, color: Color, intensity: number) => void;
  readonly ring: (x: number, z: number, radius: number, color: Color, duration: number) => void;
  readonly addObject: (object: Object3D) => void;
  readonly trauma: (amount: number) => void;
}

export interface InfernoSet {
  start(area: AreaState, color: Color): boolean;
  pulse(area: AreaState, hits: number): boolean;
  drop(id: number): boolean;
  released(actorId: number, skillId: string): boolean;
  update(dt: number, world: World): void;
  clear(): void;
}

interface InfernoShown {
  readonly floor: GroundLight;
  readonly core: GroundLight;
  readonly rim: GroundLight;
  readonly scale: { readonly floor: number; readonly core: number; readonly rim: number };
  readonly radius: number;
  readonly color: Color;
  readonly hot: Color;
  readonly center: Vec2;
  readonly owner: number;
  readonly release: string | null;
  flared: boolean;
  ended: number;
  stoked: number;
  heat: number;
  reach: number;
  strength: number;
  live: boolean;
  tongueTimer: number;
}

export function isInferno(area: AreaState): boolean {
  const delivery: AreaDelivery | null = areaOf(area.skill);
  return delivery !== null && delivery.anchor === 'caster' && delivery.stoke !== null && delivery.stoke.grow > 0 && area.skill.vfx.style === 'fire';
}

function approach(value: number, target: number, rate: number, dt: number): number {
  return target + (value - target) * Math.exp(-rate * dt);
}

function round(radius: number, look: GroundLightLook, color: Color): GroundLight {
  return createGroundLight(color, { kind: 'round', radius, inner: 0, arc: Math.PI * 2 }, look);
}

function spot(center: Vec2, reach: number, rim: boolean, random: () => number): Vec2 {
  const angle: number = random() * Math.PI * 2;
  const share: number = rim ? INFERNO_VIEW.rimFrom + random() * INFERNO_VIEW.rimSpan : Math.sqrt(random()) * INFERNO_VIEW.innerShare;
  return { x: center.x + Math.sin(angle) * reach * share, z: center.z + Math.cos(angle) * reach * share };
}

export function infernoGlow(heat: number): { readonly floor: number; readonly core: number; readonly rim: number; readonly light: number } {
  const h: number = Math.min(1, Math.max(0, heat));
  return {
    floor: INFERNO_VIEW.floorGlow + INFERNO_VIEW.floorHotGlow * h,
    core: INFERNO_VIEW.coreGlow + INFERNO_VIEW.coreHotGlow * h,
    rim: INFERNO_VIEW.rimGlow + INFERNO_VIEW.rimHotGlow * h,
    light: INFERNO_VIEW.light + INFERNO_VIEW.hotLight * h,
  };
}

export function infernoTongues(heat: number): number {
  return INFERNO_VIEW.tongues + Math.round(INFERNO_VIEW.hotTongues * Math.min(1, Math.max(0, heat)));
}

export function createInfernoSet(kit: InfernoKit, random: () => number = Math.random): InfernoSet {
  let endings: number = 0;
  const shown: Map<number, InfernoShown> = new Map<number, InfernoShown>();
  const light: PointLight = new PointLight(INFERNO_VIEW.hot, 0, INFERNO_VIEW.lightRange, INFERNO_VIEW.lightDecay);
  kit.addObject(light);

  const place = (view: InfernoShown, time: number): void => {
    const y: number = floorUp(view.center.x, GROUND_LIGHT.height, view.center.z);
    const grown: number = view.reach / view.radius;
    view.floor.mesh.position.set(view.center.x, y, view.center.z);
    view.core.mesh.position.set(view.center.x, y + INFERNO_VIEW.coreLift, view.center.z);
    view.rim.mesh.position.set(view.center.x, y + INFERNO_VIEW.rimLift, view.center.z);
    view.floor.mesh.scale.setScalar(view.scale.floor * grown);
    view.core.mesh.scale.setScalar(view.scale.core * grown);
    view.rim.mesh.scale.setScalar(view.scale.rim * grown);
    const glow = infernoGlow(view.heat);
    view.floor.pose(glow.floor * view.strength, time);
    view.core.pose(glow.core * view.strength, time);
    view.rim.pose(glow.rim * view.strength, time);
  };

  const tongues = (view: InfernoShown, count: number, rimShare: number): void => {
    const flame: Color = hotter(view.color, view.heat);
    const tall: number = 1 + INFERNO_VIEW.tongueHotLift * view.heat;
    for (let index: number = 0; index < count; index += 1) {
      const at: Vec2 = spot(view.center, view.reach, random() < rimShare, random);
      kit.spray(at.x, INFERNO_VIEW.tongueHeight, at.z, flame, INFERNO_VIEW.clump, { ...TONGUE, lift: { min: TONGUE.lift.min * tall, max: TONGUE.lift.max * tall } });
    }
    const embers: number = (random() < INFERNO_VIEW.emberChance ? 1 : 0) + Math.round(INFERNO_VIEW.hotEmbers * view.heat * random());
    for (let index: number = 0; index < embers; index += 1) {
      const at: Vec2 = spot(view.center, view.reach, false, random);
      kit.spray(at.x, INFERNO_VIEW.emberHeight, at.z, view.hot, 1, EMBER);
    }
  };

  const flareOut = (view: InfernoShown): void => {
    const reach: number = view.reach;
    tongues(view, (INFERNO_VIEW.flareTongues + 1) * infernoTongues(view.stoked), 1);
    flare(kit, view.center, reach, view.color, view.stoked, random);
  };

  const end = (view: InfernoShown): void => {
    if (!view.live) return;
    endings += 1;
    view.ended = endings;
    view.live = false;
  };

  const dispose = (view: InfernoShown): void => {
    view.floor.dispose();
    view.core.dispose();
    view.rim.dispose();
  };

  return {
    start(area: AreaState, color: Color): boolean {
      const delivery: AreaDelivery | null = areaOf(area.skill);
      if (delivery === null || !isInferno(area)) return false;
      const radius: number = delivery.radius;
      const hot: Color = color.clone().lerp(new Color(INFERNO_VIEW.hot), INFERNO_VIEW.hotMix);
      const deep: Color = color.clone().lerp(new Color(INFERNO_VIEW.deep), INFERNO_VIEW.deepMix);
      const floor: GroundLight = round(radius, { fill: INFERNO_VIEW.floor.fill, band: INFERNO_VIEW.floor.band, width: radius * INFERNO_VIEW.floor.width, wobble: radius * INFERNO_VIEW.floor.wobble, grain: INFERNO_VIEW.floor.grain }, deep);
      const core: GroundLight = round(radius * INFERNO_VIEW.core.share, { fill: INFERNO_VIEW.core.fill, band: INFERNO_VIEW.core.band, width: radius * INFERNO_VIEW.core.width, wobble: radius * INFERNO_VIEW.core.wobble, grain: INFERNO_VIEW.core.grain }, hot);
      const rim: GroundLight = round(radius, { fill: INFERNO_VIEW.rim.fill, band: INFERNO_VIEW.rim.band, width: radius * INFERNO_VIEW.rim.width, wobble: radius * INFERNO_VIEW.rim.wobble, grain: INFERNO_VIEW.rim.grain, hollow: INFERNO_VIEW.rim.hollow }, hot);
      for (const ground of [floor, core, rim]) kit.addObject(ground.mesh);
      const view: InfernoShown = { floor, core, rim, scale: { floor: floor.mesh.scale.x, core: core.mesh.scale.x, rim: rim.mesh.scale.x }, radius, color: color.clone(), hot, center: { x: area.pos.x, z: area.pos.z }, owner: area.ownerId, release: delivery.hold?.release ?? null, flared: false, ended: 0, stoked: 0, heat: 0, reach: radius, strength: 0, live: true, tongueTimer: 0 };
      shown.set(area.id, view);
      place(view, 0);
      tongues(view, INFERNO_VIEW.pulseTongues, 1);
      return true;
    },
    pulse(area: AreaState, hits: number): boolean {
      const view: InfernoShown | undefined = shown.get(area.id);
      if (view === undefined) return false;
      const delivery: AreaDelivery | null = areaOf(area.skill);
      const heat: number = delivery === null ? view.heat : stokeShare(delivery, area.pulses);
      tongues(view, INFERNO_VIEW.pulseTongues + Math.round(INFERNO_VIEW.hotPulseTongues * heat), INFERNO_VIEW.rimShare);
      kit.flashLight(view.center.x, INFERNO_VIEW.lightHeight, view.center.z, view.hot, INFERNO_VIEW.pulseLight + INFERNO_VIEW.hotPulseLight * heat);
      if (hits > 0) kit.trauma(area.skill.shake);
      return true;
    },
    drop(id: number): boolean {
      const view: InfernoShown | undefined = shown.get(id);
      if (view === undefined) return false;
      end(view);
      return true;
    },
    released(actorId: number, skillId: string): boolean {
      let newest: InfernoShown | null = null;
      for (const view of shown.values()) {
        if (view.live || view.owner !== actorId || view.release !== skillId) continue;
        if (newest === null || view.ended > newest.ended) newest = view;
      }
      if (newest === null || newest.flared) return false;
      newest.flared = true;
      flareOut(newest);
      return true;
    },
    update(dt: number, world: World): void {
      let lead: InfernoShown | null = null;
      for (const [id, view] of shown) {
        const area: AreaState | undefined = view.live ? world.areas.find((candidate: AreaState): boolean => candidate.id === id) : undefined;
        if (area === undefined) end(view);
        const delivery: AreaDelivery | null = area === undefined ? null : areaOf(area.skill);
        if (area !== undefined && delivery !== null) {
          view.center.x = area.pos.x;
          view.center.z = area.pos.z;
          view.stoked = stokeShare(delivery, area.pulses);
          view.heat = approach(view.heat, view.stoked, INFERNO_VIEW.heatRate, dt);
          view.reach = approach(view.reach, areaReach(area, delivery), INFERNO_VIEW.reachRate, dt);
        }
        view.strength = approach(view.strength, view.live ? 1 : 0, view.live ? INFERNO_VIEW.riseRate : INFERNO_VIEW.fadeRate, dt);
        view.floor.mesh.rotation.z += INFERNO_VIEW.floorRoll * dt;
        view.core.mesh.rotation.z += INFERNO_VIEW.coreRoll * dt;
        view.rim.mesh.rotation.z += INFERNO_VIEW.rimRoll * dt;
        place(view, world.time);
        if (!view.live && view.strength < INFERNO_VIEW.goneBelow) {
          dispose(view);
          shown.delete(id);
          continue;
        }
        if (view.live) {
          view.tongueTimer += dt;
          while (view.tongueTimer >= INFERNO_VIEW.tongueEvery) {
            view.tongueTimer -= INFERNO_VIEW.tongueEvery;
            tongues(view, infernoTongues(view.heat), INFERNO_VIEW.rimShare);
          }
        }
        if (lead === null || view.strength * (1 + view.heat) > lead.strength * (1 + lead.heat)) lead = view;
      }
      if (lead === null) {
        light.intensity = 0;
        return;
      }
      const flicker: number = 1 - INFERNO_VIEW.flickerDepth * (0.5 + 0.5 * Math.sin(world.time * INFERNO_VIEW.flickerRate) * Math.sin(world.time * INFERNO_VIEW.flickerRate * INFERNO_VIEW.flickerBeat + INFERNO_VIEW.flickerPhase));
      light.color.copy(lead.hot);
      light.position.set(lead.center.x, floorUp(lead.center.x, INFERNO_VIEW.lightHeight, lead.center.z), lead.center.z);
      light.intensity = infernoGlow(lead.heat).light * lead.strength * flicker;
    },
    clear(): void {
      for (const view of shown.values()) dispose(view);
      shown.clear();
      light.intensity = 0;
    },
  };
}
