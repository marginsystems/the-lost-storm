import { standLift } from './terrain-lift.ts';
import type { Object3D, Scene } from 'three';
import { Group, Quaternion, Vector3 } from 'three';
import type { Content, ItemBaseDef } from '../../sim/content/types.ts';
import { baseOf } from '../../sim/items.ts';
import type { GroundItem, World, WorldEvent } from '../../sim/world/types.ts';
import type { CharacterLibrary } from './character-loader.ts';
import { COINS, coinCount, coinSlots, firstLanding } from './coin-fall.ts';
import type { CoinSlot } from './coin-fall.ts';
import type { CoinHeap, CoinPile } from './coin-heap.ts';
import { COIN_LOOK, createCoinHeap } from './coin-heap.ts';
import { takenBy } from './coin-pull.ts';
import { CONTACT_SHADOW, contactShadow, contactShadows, createContactShadowPool, type ContactShadowPool, type ContactShadowSlot } from './contact-shadow.ts';
import { skipRainMirror } from './rain-mirror.ts';
import type { DropLooks } from './drop-looks.ts';
import { createDropLooks } from './drop-looks.ts';
import { createDropTosses, type DropTosses, type TossAge } from './drop-toss.ts';
import { createFindReady, findCompiler, type FindCompiler, type FindReady, type FindStage } from './find-ready.ts';
import type { GroundTemplate } from './ground-models.ts';
import { groundModelReady, groundTemplate } from './ground-models.ts';
import type { Keepsake } from './keepsake.ts';
import { createKeepsake } from './keepsake.ts';
import type { LootLight, LootLights } from './loot-lights.ts';
import { heroRig } from '../../sim/hero.ts';
import { createLootLights } from './loot-lights.ts';
import type { LootTouch } from './loot-landing.ts';
import type { MarkerChoice } from './loot-marker.ts';
import { markerFor } from './loot-marker.ts';
import type { TossPose } from './loot-toss.ts';
import { impactIn, TOSS, tossPose } from './loot-toss.ts';
import type { FramePacer } from './paced-work.ts';
import { workPaced } from './paced-work.ts';
import { newLooks } from './program-look.ts';
import { settledPiece, springTo, WEAR_FADE, type Springy } from './wear-spring.ts';

export const LOOT = {
  lightSeedStep: 0.137,
  longestFrame: 0.1,
  yawSeedStep: 0.618034,
  shadowFallScale: 0.5,
  reachPerFootprint: 0.66,
  clearedBy: 0.5,
  coinShadow: 0.85,
  coinShadowIn: 0.14,
  trailFrom: 0.05,
} as const;

const DEGREES: number = Math.PI / 180;
const UP: Vector3 = new Vector3(0, 1, 0);

interface Lit {
  readonly marker: MarkerChoice;
  readonly light: LootLight | null;
  restingOn: World['zone'] | null;
  seenAge: number;
}

interface GoldEntry extends Lit {
  readonly kind: 'gold';
  readonly group: Group;
  readonly pile: CoinPile;
  readonly shadow: ContactShadowSlot;
  readonly landsAt: number;
}

interface ModelEntry extends Lit {
  readonly kind: 'model';
  readonly group: Group;
  readonly pivot: Group;
  readonly shadow: ContactShadowSlot;
  readonly footprint: number;
  readonly yaw: number;
  readonly waiting: boolean;
  readonly size: Springy;
  hidden: boolean;
}

interface KeepsakeEntry extends Lit {
  readonly kind: 'keepsake';
  readonly group: Group;
  readonly keepsake: Keepsake;
}

type LootEntry = GoldEntry | ModelEntry | KeepsakeEntry;

export interface LootView {
  readonly tossAge: TossAge;
  readonly unseen: (ground: GroundItem) => boolean;
  sync(world: World, happened: readonly WorldEvent[], extra?: readonly GroundItem[]): readonly LootTouch[];
  standIns(world: World): Object3D[];
  dropStandIns(world: World, rig: string, pacer: FramePacer): Promise<Object3D[]>;
  aheadStandIns(): Object3D[];
}

function baseFor(world: World, ground: GroundItem): ItemBaseDef | null {
  return ground.content.kind === 'item' ? baseOf(world.content, ground.content.item) : null;
}

export function keptAsKeepsake(base: ItemBaseDef | null): boolean {
  return base === null || base.ground.model === 'bundle' || base.ground.model === 'pouch';
}

export function droppable(content: Content): ItemBaseDef[] {
  return [...content.itemBases.values()].filter((base: ItemBaseDef): boolean => base.dropWeight > 0 && !keptAsKeepsake(base));
}

export function randomDropStandIns(world: World, looks: DropLooks): Object3D[] {
  const zone = world.zone;
  if (zone.id === world.content.world.opening && zone.kind === 'void' && zone.packs.length === 0 && zone.surge === null) return [];
  return looks.standIns();
}

export function hiddenWhileLoading(ground: GroundItem, waiting: boolean): boolean {
  return waiting && ground.find !== null;
}

export function zoneFinds(world: World): ItemBaseDef[] {
  return (world.zone.void?.encounters ?? []).flatMap((met): ItemBaseDef[] => {
    if (met.find.type !== 'item') return [];
    const base: ItemBaseDef | undefined = world.content.itemBases.get(met.find.item);
    return base === undefined ? [] : [base];
  });
}

function seededYaw(id: number, jitterDegrees: number): number {
  const unit: number = (Math.abs(id) * LOOT.yawSeedStep) % 1;
  return (unit * 2 - 1) * jitterDegrees * DEGREES;
}

export function createLootView(scene: Scene, library: CharacterLibrary, stage: FindStage | null = null): LootView {
  const heap: CoinHeap = createCoinHeap();
  scene.add(heap.mesh);
  const shadows: ContactShadowPool = createContactShadowPool(scene);
  const entries: Map<number, LootEntry> = new Map<number, LootEntry>();
  const seen: Set<number> = new Set<number>();

  const lights: LootLights = createLootLights();
  scene.add(...lights.meshes);
  let lastTime: number | null = null;
  let lastZone: string | null = null;
  const templates: Map<string, GroundTemplate> = new Map<string, GroundTemplate>();
  const dropLooks: DropLooks = createDropLooks();
  const keepsakeStandIn: Keepsake = createKeepsake();
  const travel: Vector3 = new Vector3();
  const taker: Vector3 = new Vector3();
  const across: Vector3 = new Vector3();
  const turned: Quaternion = new Quaternion();
  let floorHeight: number = 0;

  const templateFor = (world: World, base: ItemBaseDef, hero: string = heroRig(world.content, world.player.hero)): GroundTemplate => {
    const key: string = `${hero}|${base.id}`;
    const cached: GroundTemplate | undefined = templates.get(key);
    if (cached !== undefined && (!cached.waiting || !groundModelReady(world.content, library, base, hero))) return cached;
    const made: GroundTemplate = groundTemplate(world.content, library, base, hero);
    if (cached === undefined || !made.waiting) templates.set(key, made);
    return cached !== undefined && made.waiting ? cached : made;
  };

  const findModel = (world: World, base: ItemBaseDef): Object3D | null => {
    if (keptAsKeepsake(base)) return null;
    const template: GroundTemplate = templateFor(world, base);
    return template.waiting ? null : template.model.clone(true);
  };
  const queue = stage === null ? null : findCompiler(stage);
  const compile: FindCompiler | null = queue?.compile ?? null;
  const finds: FindReady | null = compile === null ? null : createFindReady({ model: findModel, compile });
  const tosses: DropTosses = createDropTosses(compile);
  const modelReady = (world: World, ground: GroundItem): boolean => {
    const base: ItemBaseDef | null = baseFor(world, ground);
    if (base === null) return true;
    const template: GroundTemplate = templateFor(world, base);
    return !template.waiting && (ground.find !== null || tosses.prepared(template.model));
  };

  const lightFor = (marker: MarkerChoice, id: number): LootLight | null => {
    const seed: number = (Math.abs(id) * LOOT.lightSeedStep) % 1;
    switch (marker.kind) {
      case 'none':
        return null;
      case 'bolt':
        return lights.add('bolt', '', 0, seed);
      case 'gold':
        return lights.add('glint', COIN_LOOK.shine, 0, seed);
      case 'glow':
        return lights.add('glow', marker.color, 0, seed);
      case 'shaft':
        break;
    }
    return lights.add('shaft', marker.color, marker.step, seed);
  };

  const hides = (ground: GroundItem, base: ItemBaseDef | null, waiting: boolean): boolean => tosses.bare(ground) || hiddenWhileLoading(ground, waiting || (base !== null && finds?.ready(base.id) === false));

  const build = (world: World, ground: GroundItem, age: number, late: boolean): LootEntry => {
    const group: Group = new Group();
    scene.add(group);
    const marker: MarkerChoice = markerFor(world.content, world.zone, ground);
    const lit: Lit = { marker, light: lightFor(marker, ground.id), restingOn: null, seenAge: age };
    if (ground.content.kind === 'gold') {
      const slots: readonly CoinSlot[] = coinSlots(ground.id, coinCount(ground.content.amount));
      return { kind: 'gold', group, pile: heap.add(slots), shadow: shadows.take(), landsAt: firstLanding(slots), ...lit };
    }
    const base: ItemBaseDef | null = baseFor(world, ground);
    if (ground.find !== null && keptAsKeepsake(base)) {
      const keepsake: Keepsake = createKeepsake();
      group.add(keepsake.group);
      return { kind: 'keepsake', group, keepsake, ...lit };
    }
    const shadow: ContactShadowSlot = shadows.take();
    const pivot: Group = new Group();
    pivot.rotation.order = 'YXZ';
    pivot.position.y = world.zone.floorHeight;
    group.add(pivot);
    if (base === null) return { kind: 'model', group, pivot, shadow, footprint: 1, yaw: 0, waiting: false, size: { value: 1, velocity: 0, target: 1 }, hidden: false, ...lit };
    const template: GroundTemplate = templateFor(world, base);
    const cloned: Object3D = template.model.clone(true);
    skipRainMirror(cloned);
    pivot.add(cloned);
    const hidden: boolean = hides(ground, base, template.waiting);
    pivot.visible = !hidden;
    return { kind: 'model', group, pivot, shadow, footprint: template.footprint, yaw: seededYaw(ground.id, base.ground.yawJitter), waiting: template.waiting, size: { value: hidden || late ? 0 : 1, velocity: 0, target: 1 }, hidden, ...lit };
  };

  const reveal = (entry: ModelEntry, ground: GroundItem, base: ItemBaseDef | null, dt: number): void => {
    if (entry.hidden && hides(ground, base, entry.waiting)) return;
    entry.hidden = false;
    entry.pivot.visible = true;
    springTo(entry.size, Math.min(dt, WEAR_FADE.longestStep), WEAR_FADE.overshoot);
    entry.pivot.scale.setScalar(entry.size.value);
  };

  const release = (entry: LootEntry, taken: boolean = false): void => {
    entry.light?.release();
    entry.group.removeFromParent();
    if (entry.kind === 'gold') {
      entry.shadow.release();
      if (taken) entry.pile.pull();
      else entry.pile.release();
    }
    if (entry.kind === 'model') entry.shadow.release();
    if (entry.kind === 'keepsake') entry.keepsake.dispose();
  };

  const tumble = (entry: ModelEntry, pose: TossPose, height: number, ground: GroundItem): void => {
    const dx: number = ground.pos.x - ground.from.x;
    const dz: number = ground.pos.z - ground.from.z;
    const way: number = Math.hypot(dx, dz);
    if (way > 0) {
      travel.set(dx / way, 0, dz / way);
      across.set(travel.z, 0, -travel.x);
    } else {
      travel.set(0, 0, 1);
      across.set(1, 0, 0);
    }
    entry.pivot.quaternion
      .setFromAxisAngle(across, pose.tilt)
      .multiply(turned.setFromAxisAngle(travel, pose.roll))
      .multiply(turned.setFromAxisAngle(UP, entry.yaw));
    const near: number = 1 - Math.min(1, height / LOOT.clearedBy);
    entry.pivot.position.y = floorHeight + near * entry.footprint * LOOT.reachPerFootprint * Math.max(Math.abs(Math.sin(pose.tilt)), Math.abs(Math.sin(pose.roll)));
  };

  const touchOf = (entry: LootEntry, age: number, height: number, x: number, z: number): LootTouch | null => {
    const strength: number = entry.kind === 'gold' ? Number(entry.seenAge < entry.landsAt && age >= entry.landsAt) : impactIn(entry.seenAge, age);
    if (strength > 0) return { kind: 'land', marker: entry.marker, strength, x, y: 0, z };
    const flying: boolean = entry.kind !== 'gold' && height > LOOT.trailFrom && age < TOSS.flight && age > entry.seenAge;
    return flying ? { kind: 'trail', marker: entry.marker, strength: 1, x, y: height, z } : null;
  };

  return {
    tossAge: tosses.age,
    unseen: tosses.unseen,
    standIns(world: World): Object3D[] {
      const scripted: Object3D[] = zoneFinds(world).flatMap((base: ItemBaseDef): Object3D[] => {
        if (keptAsKeepsake(base)) return [];
        const template: GroundTemplate = templateFor(world, base);
        return template.waiting ? [] : [template.model.clone(true)];
      });
      return [heap.standIn(), contactShadow(), contactShadows(1), keepsakeStandIn.group, ...scripted, ...randomDropStandIns(world, dropLooks), ...lights.standIns()];
    },
    aheadStandIns: (): Object3D[] => [heap.standIn(), keepsakeStandIn.group, ...dropLooks.standIns()],
    async dropStandIns(world: World, rig: string, pacer: FramePacer): Promise<Object3D[]> {
      const made: Object3D[] = [];
      await workPaced(
        droppable(world.content),
        (base: ItemBaseDef): void => {
          const template: GroundTemplate = templateFor(world, base, rig);
          if (!template.waiting) made.push(template.model);
        },
        pacer,
      );
      const fresh: Object3D[] = newLooks(made);
      dropLooks.remember(fresh);
      return randomDropStandIns(world, dropLooks);
    },
    sync(world: World, happened: readonly WorldEvent[], extra: readonly GroundItem[] = []): readonly LootTouch[] {
      const touches: LootTouch[] = [];
      floorHeight = world.zone.floorHeight;
      const dt: number = lastTime === null ? 0 : Math.min(LOOT.longestFrame, Math.max(0, world.time - lastTime));
      lastTime = world.time;
      const moved: boolean = lastZone !== world.zone.id;
      seen.clear();
      if (moved) {
        for (const entry of entries.values()) release(entry);
        entries.clear();
        tosses.keep(seen);
        lights.clear();
        heap.forgetPulled();
        tosses.forgetPrepared();
        lastZone = world.zone.id;
      }
      finds?.step(world, dt);
      for (const ground of extra.length === 0 ? world.ground : [...world.ground, ...extra]) {
        seen.add(ground.id);
        if (!tosses.out(ground, (): boolean => modelReady(world, ground))) continue;
        const age: number = tosses.age(ground);
        let entry: LootEntry | undefined = entries.get(ground.id);
        let late: boolean = false;
        if (entry?.kind === 'model' && entry.waiting && modelReady(world, ground)) {
          late = entry.hidden;
          release(entry);
          entry = undefined;
        }
        if (entry === undefined) {
          entry = build(world, ground, age, late);
          entries.set(ground.id, entry);
        }
        const settled: boolean = age >= (entry.kind === 'gold' ? COINS.rest : TOSS.rest);
        if (settled && entry.restingOn === world.zone && entry.group.position.x === ground.pos.x && entry.group.position.z === ground.pos.z) continue;
        const pose: TossPose = tossPose(age, (Math.abs(ground.id) * LOOT.yawSeedStep) % 1);
        const x: number = pose.share === 1 ? ground.pos.x : ground.from.x + (ground.pos.x - ground.from.x) * pose.share;
        const z: number = pose.share === 1 ? ground.pos.z : ground.from.z + (ground.pos.z - ground.from.z) * pose.share;
        const rest: number = standLift(world.zone, world.content.props, ground.pos.x, ground.pos.z);
        const lift: number = pose.share === 1 ? rest : standLift(world.zone, world.content.props, x, z);
        if (entry.light !== null) {
          entry.light.place(ground.pos.x, floorHeight + rest, ground.pos.z);
          entry.light.show(age >= (entry.kind === 'gold' ? entry.landsAt : TOSS.flight));
        }
        const touch: LootTouch | null = touchOf(entry, age, pose.height, x, z);
        if (touch !== null) touches.push(touch);
        entry.seenAge = age;
        switch (entry.kind) {
          case 'gold': {
            entry.pile.place(age, ground.from.x, ground.from.z, ground.pos.x, floorHeight + rest, ground.pos.z);
            entry.group.position.set(ground.pos.x, rest, ground.pos.z);
            const coinScale: number = LOOT.coinShadow * Math.min(1, Math.max(0.001, (age - entry.landsAt) / LOOT.coinShadowIn));
            entry.shadow.place(ground.pos.x, floorHeight + rest + CONTACT_SHADOW.lift, ground.pos.z, coinScale, coinScale, coinScale, 0);
            break;
          }
          case 'keepsake':
            entry.group.position.set(x, pose.height + lift, z);
            break;
          case 'model': {
            reveal(entry, ground, baseFor(world, ground), dt);
            entry.group.position.set(x, pose.height + lift, z);
            tumble(entry, pose, pose.height, ground);
            if (entry.hidden) entry.shadow.hide();
            else {
              const shadowScale: number = (entry.size.value * entry.footprint) / (1 + pose.height * LOOT.shadowFallScale);
              entry.shadow.place(x, floorHeight + lift + CONTACT_SHADOW.lift, z, shadowScale, shadowScale, shadowScale, 0);
            }
            break;
          }
        }
        const revealed: boolean = entry.kind !== 'model' || (!entry.hidden && settledPiece(entry.size));
        entry.restingOn = settled && revealed ? world.zone : null;
      }
      let taken: ReadonlySet<number> | undefined;
      for (const [id, entry] of entries) {
        if (seen.has(id)) continue;
        if (entry.kind === 'gold') taken ??= takenBy(world.player.id, happened);
        release(entry, taken?.has(id));
        entries.delete(id);
      }
      queue?.flush();
      tosses.keep(seen);
      heap.update(dt, taker.set(world.player.pos.x, floorHeight + standLift(world.zone, world.content.props, world.player.pos.x, world.player.pos.z), world.player.pos.z));
      lights.update(world.time, dt);
      return touches;
    },
  };
}
