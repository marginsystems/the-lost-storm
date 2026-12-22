import type { Group } from 'three';
import { Color, PointLight, Vector3 } from 'three';
import type { Mesh, Object3D } from 'three';
import type { AreaDelivery } from '../../sim/content/shape-types.ts';
import type { SkillDef, VfxImpact } from '../../sim/content/types.ts';
import type { VfxCover, VfxShadow, VfxWater } from '../../sim/content/vfx-types.ts';
import { areaOf } from '../../sim/world/areas.ts';
import { chargeOf } from '../../sim/world/skills.ts';
import type { Actor, AreaState, MonsterState, World, WorldEvent } from '../../sim/world/types.ts';
import type { StunMarks } from './stun-marks.ts';
import { createStunMarks } from './stun-marks.ts';
import { renderBlink } from './blink-fx.ts';
import { groundArcs, skyBolt } from './effect-shapes.ts';
import type { GroundLight, GroundLightForm, GroundLightLook } from './ground-light.ts';
import type { AuraRibbonSet } from './aura-ribbons.ts';
import { createAuraRibbonSet } from './aura-ribbons.ts';
import type { InfernoSet } from './inferno-view.ts';
import { createInfernoSet } from './inferno-view.ts';
import type { ShotTint } from './projectile-views.ts';
import { createGroundLight, GROUND_LIGHT } from './ground-light.ts';
import { lap, poolOf, splash, surge, swell, whirl, WATER_LOOK } from './water-look.ts';
import { STRAND } from './strand-shape.ts';
import { createStormBolts, END, missed, placed, START, STORM_BOLTS, type StormBolts } from './storm-bolts.ts';
import { createStormVeil, type StormVeil } from './storm-veil.ts';
import { dripsDue, SOAK_COLOR, SOAK_LOOK } from './soak-look.ts';
import { burnsAsFire, burnTongues, FIRE_LOOK, flare, heatGlow, heatShare, lick } from './fire-look.ts';
import type { BurstOptions } from './particles.ts';
import type { EffectKit } from './effect-kit.ts';
import { floorUp } from './terrain-lift.ts';

export const STORM_EFFECTS = {
  arcsHeight: 0.15,
  blinkTime: 0.3,
  areaGlow: 0.34,
  areaFill: 0.2,
  gapFill: 0.035,
  gapLight: 24,
  gapGlow: 0.12,
  pullSpray: 16,
  areaBandWidth: 0.1,
  areaWobble: 0.07,
  coverFill: 0.25,
  coverBandWidth: 0.06,
  poolFill: 1,
  poolSoft: 0.45,
  poolWobble: 0.14,
  poolTint: 0.08,
  poolEdgeFill: 0.02,
  poolEdgeGlow: 0.2,
  poolEdgeWidth: 0.045,
  poolEdgeGrain: 0.7,
  biteMotes: 10,
  areaFadeOut: 0.3,
  areaGoneBelow: 0.004,
  windSpin: 2.6,
  windMotes: 7,
  windDust: 3,
  windReach: 1.15,
  stormMotes: 1,
  gapMotes: 2,
  brandSize: 0.55,
  brandHeight: 0.08,
  brandGlow: 0.3,
  brandFill: 0.35,
  brandWidth: 0.25,
  brandPulse: 0.3,
  brandRate: 9,
  chargeMotes: 4,
  chargeReach: 1.6,
  chargeLight: 50,
  chargeLightRange: 10,
  chargeLightDecay: 1.6,
  arcTime: 0.22,
  releaseWave: 0.8,
  blinkHeight: 1,
  stepPool: 1.4,
  stepMotes: 16,
  stepWakeEvery: 0.25,
  stepWakeLift: 1.3,
  strikeReach: 0.5,
  lashStagger: 0.035,
  crackleSparks: 6,
  crackleLight: 12,
} as const;

export interface StormKit {
  readonly add: (object: Mesh | Group, duration: number, tick: (t: number) => void, owner: number | null) => void;
  readonly spray: (x: number, y: number, z: number, color: Color, count: number, overrides: Partial<BurstOptions>) => void;
  readonly ring: (x: number, z: number, radius: number, color: Color, duration: number) => void;
  readonly burst: (x: number, z: number, radius: number, skill: SkillDef) => void;
  readonly flashLight: (x: number, y: number, z: number, color: Color, intensity: number) => void;
  readonly colorOf: (hex: string) => Color;
  readonly kit: EffectKit;
  readonly addObject: (object: Object3D) => void;
  readonly trauma: (amount: number) => void;
}

export interface StormEffects {
  handle(event: WorldEvent): void;
  update(dt: number, world: World): void;
  tintOf(projectileId: number): ShotTint | null;
  clear(): void;
}

interface AreaView {
  readonly light: GroundLight | null;
  readonly pool: GroundLight | null;
  readonly depth: number;
  readonly glow: number;
  readonly color: Color;
  readonly foam: Color | null;
  readonly fire: boolean;
  readonly aura: boolean;
  readonly cover: VfxCover | null;
  heat: number;
  readonly delivery: AreaDelivery;
  readonly duration: number;
  readonly ownerId: number;
  readonly skillId: string;
  readonly center: { x: number; z: number };
  age: number;
  moteTimer: number;
  lashes: number;
}

interface BrandView {
  readonly mark: GroundLight;
}

const WIND_DUST: Color = new Color(0x5d6b78);

export function createStormEffects(kit: StormKit): StormEffects {
  const areas: Map<number, AreaView> = new Map<number, AreaView>();
  const fading: GroundLight[] = [];
  const auras: AuraRibbonSet = createAuraRibbonSet(kit);
  const infernos: InfernoSet = createInfernoSet(kit);
  const brands: Map<number, BrandView> = new Map<number, BrandView>();
  const stuns: StunMarks = createStunMarks(kit);
  const veil: StormVeil = createStormVeil(kit);
  const bolts: StormBolts = createStormBolts(kit);
  const wet: Map<number, number> = new Map<number, number>();
  const at: Vector3 = new Vector3();
  const chargeGlow: PointLight = new PointLight(0xffffff, 0, STORM_EFFECTS.chargeLightRange, STORM_EFFECTS.chargeLightDecay);
  kit.addObject(chargeGlow);

  const onBlink = (event: Extract<WorldEvent, { type: 'blink' }>): void => {
    renderBlink(kit, fading, event);
  };

  const areaColor = (area: AreaState): Color => kit.colorOf(area.skill.vfx.color);

  const startArea = (area: AreaState): void => {
    const delivery: AreaDelivery | null = areaOf(area.skill);
    if (delivery === null) return;
    const color: Color = areaColor(area);
    const gap: boolean = delivery.pulse === 0 && delivery.pull === 0;
    const shadow: VfxShadow | null = poolOf(area.skill.vfx);
    const round: GroundLightForm = { kind: 'round', radius: delivery.radius, inner: 0, arc: Math.PI * 2 };
    const cover: VfxCover | null = area.skill.vfx.cover;
    if (infernos.start(area, color)) return;
    const aura: boolean = auras.start(area, color);
    const look: GroundLightLook = cover !== null
      ? { fill: STORM_EFFECTS.coverFill, band: 1, width: delivery.radius * STORM_EFFECTS.coverBandWidth, wobble: delivery.radius * cover.wobble }
      : { fill: shadow !== null ? STORM_EFFECTS.poolEdgeFill : gap ? STORM_EFFECTS.gapFill : STORM_EFFECTS.areaFill, band: 1, width: delivery.radius * (shadow !== null ? STORM_EFFECTS.poolEdgeWidth : STORM_EFFECTS.areaBandWidth), wobble: delivery.radius * STORM_EFFECTS.areaWobble, grain: shadow !== null ? STORM_EFFECTS.poolEdgeGrain : 0 };
    const shine: number = cover !== null ? cover.glow : shadow !== null ? STORM_EFFECTS.poolEdgeGlow : gap ? STORM_EFFECTS.gapGlow : STORM_EFFECTS.areaGlow;
    const light: GroundLight | null = aura ? null : createGroundLight(color, round, look);
    if (light !== null) {
      light.mesh.position.set(area.pos.x, floorUp(area.pos.x, GROUND_LIGHT.height, area.pos.z), area.pos.z);
      light.show(shine);
      kit.addObject(light.mesh);
    }
    const pool: GroundLight | null = shadow === null ? null : createGroundLight(kit.colorOf(shadow.color).clone().multiplyScalar(STORM_EFFECTS.poolTint), round, { fill: STORM_EFFECTS.poolFill, band: 0, width: delivery.radius * STORM_EFFECTS.poolSoft, wobble: delivery.radius * STORM_EFFECTS.poolWobble }, 'shade');
    if (pool !== null) {
      pool.mesh.position.set(area.pos.x, floorUp(area.pos.x, GROUND_LIGHT.height, area.pos.z), area.pos.z);
      pool.show(shadow?.strength ?? 0);
      kit.addObject(pool.mesh);
    }
    areas.set(area.id, { light, pool, depth: shadow?.strength ?? 0, glow: shine, color, foam: area.skill.vfx.water === null ? null : kit.colorOf(area.skill.vfx.water.foam), fire: burnsAsFire(area.skill.vfx) && !aura, aura, cover, heat: 0, delivery, duration: delivery.duration, ownerId: area.offence.sourceId, skillId: area.skill.id, center: { x: area.pos.x, z: area.pos.z }, age: 0, moteTimer: 0, lashes: 0 });
    if (aura) return;
    if (gap && delivery.slow < 1 && cover === null) kit.flashLight(area.pos.x, 3, area.pos.z, color, STORM_EFFECTS.gapLight);
  };

  const pulseArea = (area: AreaState, hits: number): void => {
    if (infernos.pulse(area, hits)) return;
    const view: AreaView | undefined = areas.get(area.id);
    if (view === undefined) return;
    const { delivery, color } = view;
    if (view.cover !== null) {
      if (hits > 0) kit.trauma(area.skill.shake);
      return;
    }
    if (view.fire) {
      view.heat = heatShare(delivery, area.pulses);
      flare(kit, area.pos, delivery.radius, color, view.heat, Math.random);
      if (hits > 0) kit.trauma(area.skill.shake);
      return;
    }
    if (delivery.pull > 0) {
      kit.burst(area.pos.x, area.pos.z, delivery.radius * 0.55, area.skill);
      if (view.foam !== null) surge(kit, area.pos, view.foam);
      else kit.spray(area.pos.x, 0.3, area.pos.z, color, STORM_EFFECTS.pullSpray, { speed: { min: 3, max: 9 }, lift: { min: 0.2, max: 1.4 }, life: { min: 0.3, max: 0.7 }, size: { min: 0.5, max: 1.1 }, drag: 3 });
      if (hits > 0) kit.trauma(area.skill.shake);
      return;
    }
    if (view.foam !== null) {
      swell(kit, area.pos, delivery.radius, view.foam);
      return;
    }
    const angle: number = Math.random() * Math.PI * 2;
    const reach: number = Math.random() * delivery.radius * 0.7;
    const x: number = area.pos.x + Math.sin(angle) * reach;
    const z: number = area.pos.z + Math.cos(angle) * reach;
    const lightning = area.skill.vfx.lightning;
    if (lightning !== null && delivery.anchor === 'caster') {
      crackle(view, area, hits);
      return;
    }
    if (lightning !== null) {
      const impact = area.skill.vfx.impact;
      kit.kit.skyStrike(x, z, color, lightning, delivery.radius * STORM_EFFECTS.strikeReach, impact === null ? null : missed(impact, hits), area.skill.vfx.light, 0);
      if (hits > 0) kit.trauma(area.skill.shake);
      return;
    }
    const bolt = skyBolt(color);
    bolt.position.set(x, floorUp(x, 0, z), z);
    bolts.flicker(bolt, STORM_EFFECTS.arcTime);
    const arcs = groundArcs(color, delivery.radius * 0.8);
    arcs.position.set(area.pos.x, floorUp(area.pos.x, STORM_EFFECTS.arcsHeight, area.pos.z), area.pos.z);
    bolts.flicker(arcs, STORM_EFFECTS.arcTime);
    kit.flashLight(x, 3, z, color, hits > 0 ? 70 : 40);
    kit.spray(x, 0.3, z, color, 10, { speed: { min: 1, max: 5 }, lift: { min: 1, max: 6 }, life: { min: 0.2, max: 0.5 } });
    if (hits > 0) kit.trauma(area.skill.shake);
  };

  const crackle = (view: AreaView, area: AreaState, hits: number): void => {
    view.lashes = 0;
    kit.spray(area.pos.x, STORM_BOLTS.bodyHeight, area.pos.z, view.color, STORM_EFFECTS.crackleSparks, { speed: { min: 1, max: 4 }, lift: { min: 0.5, max: 3 }, life: { min: 0.15, max: 0.35 }, size: { min: 0.15, max: 0.35 } });
    kit.flashLight(area.pos.x, STORM_BOLTS.bodyHeight, area.pos.z, view.color, STORM_EFFECTS.crackleLight);
    if (hits > 0) kit.trauma(area.skill.shake);
  };

  const onLash = (event: Extract<WorldEvent, { type: 'damage' }>): void => {
    const water: VfxWater | null = event.skill.vfx.water;
    if (water !== null && (areaOf(event.skill) !== null || event.skill.vfx.wave !== null)) splash(kit, event.pos, kit.colorOf(water.foam), event.skill.spent);
    const shadow: VfxShadow | null = event.skill.vfx.shadow;
    if (shadow !== null && areaOf(event.skill) !== null) kit.spray(event.pos.x, STORM_BOLTS.bodyHeight, event.pos.z, kit.colorOf(event.skill.vfx.color), STORM_EFFECTS.biteMotes, { speed: { min: 0.3, max: 1.4 }, lift: { min: 0.6, max: 2 }, life: { min: 0.5, max: 0.9 }, size: { min: 0.45, max: 0.8 }, gravity: -0.6, drag: 1, jitter: 0.3 });
    const lightning = event.skill.vfx.lightning;
    if (lightning === null || areaOf(event.skill)?.anchor !== 'caster') return;
    const view: AreaView | undefined = [...areas.values()].find((shown: AreaView): boolean => shown.ownerId === event.sourceId && shown.skillId === event.skill.id);
    if (view === undefined) return;
    const delay: number = view.lashes * STORM_EFFECTS.lashStagger;
    view.lashes += 1;
    kit.kit.strike(placed(START, view.center, STORM_BOLTS.bodyHeight), placed(END, event.pos, STORM_BOLTS.bodyHeight), view.color, lightning, delay);
    const impact: VfxImpact | null = event.skill.vfx.impact;
    if (impact !== null) kit.kit.impact(event.pos.x, event.pos.z, view.color, impact, event.skill.vfx.light, delay + STRAND.lead);
  };

  const dropArea = (id: number): void => {
    if (infernos.drop(id)) return;
    auras.drop(id);
    const view: AreaView | undefined = areas.get(id);
    if (view === undefined) return;
    if (view.light !== null) {
      view.light.show(0);
      fading.push(view.light);
    }
    if (view.pool !== null) {
      view.pool.show(0);
      fading.push(view.pool);
    }
    areas.delete(id);
  };

  const onBrand = (event: Extract<WorldEvent, { type: 'brand' }>): void => {
    const color: Color = kit.colorOf(event.skill.vfx.color);
    if (!event.burst) {
      kit.spray(event.pos.x, STORM_BOLTS.bodyHeight, event.pos.z, color, 10, { speed: { min: 0.5, max: 2 }, lift: { min: 0.5, max: 2 }, life: { min: 0.3, max: 0.6 }, gravity: -1 });
      return;
    }
    const delivery = event.skill.delivery;
    kit.burst(event.pos.x, event.pos.z, delivery.type === 'nova' ? delivery.radius : 2, event.skill);
    kit.trauma(event.skill.shake);
  };

  const onArea = (event: Extract<WorldEvent, { type: 'area' }>): void => {
    if (event.area.skill.vfx.burn !== null) return;
    if (event.stage === 'start') startArea(event.area);
    else if (event.stage === 'pulse') pulseArea(event.area, event.hits);
    else dropArea(event.area.id);
  };

  const onRelease = (event: Extract<WorldEvent, { type: 'skill_impact' }>): void => {
    if (infernos.released(event.actorId, event.skill.id)) return;
    const delivery = event.skill.delivery;
    if (event.skill.press?.type !== 'charge' || delivery.type !== 'arc') return;
    const x: number = event.origin.x + event.direction.x * 1.2;
    const z: number = event.origin.z + event.direction.z * 1.2;
    kit.burst(x, z, delivery.reach * STORM_EFFECTS.releaseWave, event.skill);
    const lightning = event.skill.vfx.lightning;
    if (lightning !== null) kit.kit.skyStrike(x, z, kit.colorOf(event.skill.vfx.color), lightning, delivery.reach * STORM_EFFECTS.releaseWave, event.skill.vfx.impact, event.skill.vfx.light, 0);
  };

  const motes = (view: AreaView, area: AreaState, dt: number): void => {
    const { delivery, color } = view;
    if (view.cover !== null || view.aura) return;
    view.moteTimer -= dt;
    if (view.moteTimer > 0) return;
    if (view.fire) {
      view.moteTimer = FIRE_LOOK.lickEvery;
      lick(kit, area.pos, delivery.radius, delivery.pull, color, view.heat, Math.random);
      return;
    }
    if (view.foam !== null) {
      view.moteTimer = delivery.pull > 0 ? WATER_LOOK.swirlEvery : WATER_LOOK.lapEvery;
      if (delivery.pull > 0) whirl(kit, area.pos, delivery.radius, delivery.pull, view.foam, Math.random);
      else lap(kit, area.pos, delivery.radius, view.foam, Math.random);
      return;
    }
    view.moteTimer = 0.05;
    if (delivery.pull > 0) {
      for (let index: number = 0; index < STORM_EFFECTS.windMotes; index += 1) {
        const angle: number = Math.random() * Math.PI * 2;
        const x: number = area.pos.x + Math.sin(angle) * delivery.radius;
        const z: number = area.pos.z + Math.cos(angle) * delivery.radius;
        const swirl: number = angle + Math.PI + STORM_EFFECTS.windSpin * 0.3;
        kit.spray(x, 0.3 + Math.random() * 1.4, z, color, 1, { dirX: Math.sin(swirl), dirZ: Math.cos(swirl), spread: 0.3, speed: { min: delivery.pull * 0.8, max: delivery.pull * 1.3 }, lift: { min: -0.2, max: 0.6 }, life: { min: 0.35, max: 0.6 }, size: { min: 0.35, max: 0.9 }, gravity: 0, drag: 0.5 });
      }
      for (let index: number = 0; index < STORM_EFFECTS.windDust; index += 1) {
        const angle: number = Math.random() * Math.PI * 2;
        const reach: number = delivery.radius * STORM_EFFECTS.windReach;
        const swirl: number = angle + Math.PI + STORM_EFFECTS.windSpin * 0.2;
        kit.spray(area.pos.x + Math.sin(angle) * reach, 0.15, area.pos.z + Math.cos(angle) * reach, WIND_DUST, 1, { dirX: Math.sin(swirl), dirZ: Math.cos(swirl), spread: 0.4, speed: { min: delivery.pull * 0.5, max: delivery.pull * 0.8 }, lift: { min: 0.2, max: 1 }, life: { min: 0.5, max: 0.8 }, size: { min: 1.2, max: 2.4 }, gravity: 0.3, drag: 1.2, jitter: 0.4 });
      }
      return;
    }
    if (delivery.pulse > 0) {
      for (let index: number = 0; index < STORM_EFFECTS.stormMotes; index += 1) {
        const angle: number = Math.random() * Math.PI * 2;
        const reach: number = Math.sqrt(Math.random()) * delivery.radius;
        kit.spray(area.pos.x + Math.sin(angle) * reach, 4.5, area.pos.z + Math.cos(angle) * reach, color, 1, { speed: { min: 0, max: 0.4 }, lift: { min: -9, max: -6 }, life: { min: 0.4, max: 0.6 }, size: { min: 0.12, max: 0.22 }, gravity: 6, drag: 0 });
      }
      return;
    }
    for (let index: number = 0; index < STORM_EFFECTS.gapMotes; index += 1) {
      const angle: number = Math.random() * Math.PI * 2;
      const reach: number = Math.sqrt(Math.random()) * delivery.radius;
      kit.spray(area.pos.x + Math.sin(angle) * reach, 0.4 + Math.random() * 2, area.pos.z + Math.cos(angle) * reach, color, 1, { speed: { min: 0, max: 0.1 }, lift: { min: 0, max: 0.15 }, life: { min: 1.2, max: 2 }, size: { min: 0.15, max: 0.3 }, gravity: 0, drag: 0, jitter: 0 });
    }
  };

  const updateAreas = (dt: number, world: World): void => {
    auras.update(dt, world);
    infernos.update(dt, world);
    for (const area of world.areas) {
      const view: AreaView | undefined = areas.get(area.id);
      if (view === undefined) continue;
      view.age += dt;
      view.center.x = area.pos.x;
      view.center.z = area.pos.z;
      if (view.light !== null) {
        view.light.show(area.timeLeft > STORM_EFFECTS.areaFadeOut ? heatGlow(view.glow, view.heat) : 0);
        view.light.mesh.position.set(area.pos.x, floorUp(area.pos.x, GROUND_LIGHT.height, area.pos.z), area.pos.z);
        view.light.step(dt, world.time);
      }
      if (view.pool !== null) {
        view.pool.show(area.timeLeft > STORM_EFFECTS.areaFadeOut ? view.depth : 0);
        view.pool.mesh.position.set(area.pos.x, floorUp(area.pos.x, GROUND_LIGHT.height, area.pos.z), area.pos.z);
        view.pool.step(dt, world.time);
      }
      motes(view, area, dt);
    }
    for (const id of areas.keys()) if (!world.areas.some((area: AreaState): boolean => area.id === id)) dropArea(id);
    for (const light of fading) light.step(dt, world.time);
    for (const light of fading.filter((faded: GroundLight): boolean => faded.strength < STORM_EFFECTS.areaGoneBelow)) {
      light.dispose();
      fading.splice(fading.indexOf(light), 1);
    }
  };

  const drip = (dt: number, world: World): void => {
    for (const [id, left] of wet) {
      const target: MonsterState | undefined = world.monsters.find((monster: MonsterState): boolean => monster.id === id && monster.alive);
      if (target === undefined || left <= dt) {
        wet.delete(id);
        continue;
      }
      wet.set(id, left - dt);
      for (let drop: number = dripsDue(SOAK_LOOK.dripRate, dt, Math.random()); drop > 0; drop -= 1) {
        const angle: number = Math.random() * Math.PI * 2;
        const reach: number = Math.random() * SOAK_LOOK.dripSpread;
        const height: number = SOAK_LOOK.dripLow + Math.random() * (SOAK_LOOK.dripHigh - SOAK_LOOK.dripLow);
        kit.spray(target.pos.x + Math.sin(angle) * reach, height, target.pos.z + Math.cos(angle) * reach, SOAK_COLOR, 1, { speed: { min: 0, max: 0.2 }, lift: { min: -SOAK_LOOK.dripFall, max: 0 }, life: { min: SOAK_LOOK.dripLifeMin, max: SOAK_LOOK.dripLifeMax }, size: { min: SOAK_LOOK.dripSizeMin, max: SOAK_LOOK.dripSizeMax }, gravity: SOAK_LOOK.dripGravity, drag: 0, jitter: 0 });
      }
    }
  };

  const burning = (dt: number, world: World): void => {
    for (const actor of [world.player, ...world.monsters]) {
      if (!actor.alive || actor.burn === null || actor.burn.skill.vfx.burn !== null) continue;
      burnTongues(kit, actor.pos, kit.colorOf(actor.burn.skill.vfx.color), dripsDue(FIRE_LOOK.burnRate, dt, Math.random()), Math.random);
    }
  };

  const updateBrands = (dt: number, world: World): void => {
    const marked: readonly Actor[] = [world.player, ...world.monsters];
    for (const actor of marked) {
      const brand = actor.alive ? actor.brand : null;
      const view: BrandView | undefined = brands.get(actor.id);
      if (brand === null) {
        if (view !== undefined) {
          view.mark.dispose();
          brands.delete(actor.id);
        }
        continue;
      }
      const reach: number = actor.radius + STORM_EFFECTS.brandSize;
      const shown: BrandView = view ?? { mark: createGroundLight(kit.colorOf(brand.burst.vfx.color), { kind: 'round', radius: reach, inner: 0, arc: Math.PI * 2 }, { fill: STORM_EFFECTS.brandFill, band: 1, width: reach * STORM_EFFECTS.brandWidth, wobble: reach * STORM_EFFECTS.areaWobble }) };
      if (view === undefined) {
        kit.addObject(shown.mark.mesh);
        brands.set(actor.id, shown);
      }
      shown.mark.mesh.position.set(actor.pos.x, floorUp(actor.pos.x, STORM_EFFECTS.brandHeight, actor.pos.z), actor.pos.z);
      shown.mark.show(brand.timeLeft < 1 ? STORM_EFFECTS.brandGlow * brand.timeLeft : STORM_EFFECTS.brandGlow * (1 + STORM_EFFECTS.brandPulse * Math.sin(world.time * STORM_EFFECTS.brandRate)));
      shown.mark.step(dt, world.time);
    }
    for (const id of brands.keys()) {
      if (marked.some((actor: Actor): boolean => actor.id === id)) continue;
      const view: BrandView | undefined = brands.get(id);
      if (view !== undefined) view.mark.dispose();
      brands.delete(id);
    }
  };

  const updateCharge = (world: World): void => {
    const action = world.player.action;
    if (action === null || action.phase !== 'windup' || action.skill.press?.type !== 'charge') {
      chargeGlow.intensity = 0;
      return;
    }
    const charge: number = chargeOf(action);
    const color: Color = kit.colorOf(action.skill.vfx.color);
    const pos = world.player.pos;
    at.set(pos.x + action.direction.x * 0.3, STORM_BOLTS.handHeight + 0.6, pos.z + action.direction.z * 0.3);
    for (let index: number = 0; index < STORM_EFFECTS.chargeMotes; index += 1) {
      const angle: number = Math.random() * Math.PI * 2;
      const reach: number = STORM_EFFECTS.chargeReach * (1.2 - charge * 0.5);
      kit.spray(at.x + Math.sin(angle) * reach, at.y + (Math.random() - 0.3) * reach, at.z + Math.cos(angle) * reach, color, 1, { dirX: -Math.sin(angle), dirZ: -Math.cos(angle), spread: 0.2, speed: { min: reach * 3, max: reach * 4 }, lift: { min: -0.5, max: 0.5 }, life: { min: 0.18, max: 0.26 }, size: { min: 0.15 + charge * 0.2, max: 0.3 + charge * 0.35 }, gravity: 0, drag: 0 });
    }
    chargeGlow.color.copy(color);
    chargeGlow.position.set(at.x, floorUp(at.x, at.y, at.z), at.z);
    chargeGlow.intensity = STORM_EFFECTS.chargeLight * charge;
  };

  return {
    handle(event: WorldEvent): void {
      if (event.type === 'chain') bolts.chain(event);
      else if (event.type === 'beam') bolts.beam(event);
      else if (event.type === 'blink') onBlink(event);
      else if (event.type === 'brand') onBrand(event);
      else if (event.type === 'area') onArea(event);
      else if (event.type === 'skill_impact') onRelease(event);
      else if (event.type === 'damage') onLash(event);
      else if (event.type === 'projectile_spawn') veil.shot(event.projectile);
      else if (event.type === 'projectile_end') veil.shotEnd(event);
      else if (event.type === 'stun') stuns.landed(event);
      else if (event.type === 'soak') wet.set(event.targetId, Math.max(wet.get(event.targetId) ?? 0, event.duration));
    },
    update(dt: number, world: World): void {
      updateAreas(dt, world);
      updateBrands(dt, world);
      stuns.update(dt, world);
      drip(dt, world);
      burning(dt, world);
      veil.update(dt, world);
      updateCharge(world);
    },
    tintOf(projectileId: number): ShotTint | null {
      return veil.tintOf(projectileId);
    },
    clear(): void {
      auras.clear();
      infernos.clear();
      for (const view of areas.values()) {
        view.light?.dispose();
        view.pool?.dispose();
      }
      areas.clear();
      for (const light of fading.splice(0, fading.length)) light.dispose();
      for (const view of brands.values()) view.mark.dispose();
      brands.clear();
      stuns.clear();
      wet.clear();
      veil.clear();
      chargeGlow.intensity = 0;
    },
  };
}
