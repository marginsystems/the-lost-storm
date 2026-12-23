import { standLift } from './terrain-lift.ts';
import type { Object3D, Scene } from 'three';
import { Group, Mesh } from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Content, ItemBaseDef } from '../../sim/content/types.ts';
import { baseOf } from '../../sim/items.ts';
import type { GroundItem, World } from '../../sim/world/types.ts';
import type { CharacterLibrary } from './character-loader.ts';
import { createCoinStacks } from './coin-stack.ts';
import { CONTACT_SHADOW, contactShadow } from './contact-shadow.ts';
import type { DropLooks } from './drop-looks.ts';
import { createDropLooks } from './drop-looks.ts';
import type { GroundTemplate } from './ground-models.ts';
import { groundModelReady, groundTemplate } from './ground-models.ts';
import { loadKeptModel } from './character-loader.ts';
import type { Keepsake } from './keepsake.ts';
import { createKeepsake } from './keepsake.ts';
import type { LootLight, LootLights } from './loot-lights.ts';
import { heroRig } from '../../sim/hero.ts';
import { createLootLights } from './loot-lights.ts';
import type { MarkerChoice } from './loot-marker.ts';
import { markerFor } from './loot-marker.ts';
import type { FramePacer } from './paced-work.ts';
import { workPaced } from './paced-work.ts';
import { newLooks } from './program-look.ts';

export const LOOT = {
  coinModel: 'models/world/coins.glb',
  coinScale: 0.85,
  tossTime: 0.42,
  tossHeight: 2.6,
  bounceTime: 0.3,
  bounceHeight: 0.35,
  lightSeedStep: 0.137,
  longestFrame: 0.1,
  tumbleTurns: 2,
  yawSeedStep: 0.618034,
  shadowFallScale: 0.5,
} as const;

const FULL_TURN: number = Math.PI * 2;
const DEGREES: number = Math.PI / 180;

interface GoldEntry {
  readonly kind: 'gold';
  readonly group: Group;
}

interface ModelEntry {
  readonly kind: 'model';
  readonly group: Group;
  readonly pivot: Group;
  readonly shadow: Mesh;
  readonly footprint: number;
  readonly yaw: number;
  readonly waiting: boolean;
  readonly light: LootLight | null;
}

interface KeepsakeEntry {
  readonly kind: 'keepsake';
  readonly group: Group;
  readonly keepsake: Keepsake;
  readonly light: LootLight | null;
}

type LootEntry = GoldEntry | ModelEntry | KeepsakeEntry;

export interface LootView {
  sync(world: World, extra?: readonly GroundItem[]): void;
  standIns(world: World): Object3D[];
  dropStandIns(world: World, pacer: FramePacer): Promise<Object3D[]>;
}

function tossOffset(age: number): number {
  if (age < LOOT.tossTime) {
    const t: number = age / LOOT.tossTime;
    return 4 * LOOT.tossHeight * t * (1 - t);
  }
  const bounce: number = (age - LOOT.tossTime) / LOOT.bounceTime;
  if (bounce >= 1) return 0;
  return 4 * LOOT.bounceHeight * bounce * (1 - bounce);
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

export async function createLootView(loader: GLTFLoader, scene: Scene, library: CharacterLibrary): Promise<LootView> {
  const coins: Object3D = (await loadKeptModel(loader, LOOT.coinModel)).scene;
  coins.traverse((object: Object3D): void => {
    if (object instanceof Mesh) object.castShadow = true;
  });
  const coinStack: () => Object3D = createCoinStacks(coins);
  const entries: Map<number, LootEntry> = new Map<number, LootEntry>();

  const lights: LootLights = createLootLights();
  scene.add(...lights.meshes);
  let lastTime: number | null = null;
  let lastZone: string | null = null;
  const templates: Map<string, GroundTemplate> = new Map<string, GroundTemplate>();
  const dropLooks: DropLooks = createDropLooks();
  const keepsakeStandIn: Keepsake = createKeepsake();

  const templateFor = (world: World, base: ItemBaseDef): GroundTemplate => {
    const hero: string = heroRig(world.content, world.player.hero);
    const key: string = `${hero}|${base.id}`;
    const cached: GroundTemplate | undefined = templates.get(key);
    if (cached !== undefined && (!cached.waiting || !groundModelReady(world.content, library, base, hero))) return cached;
    const made: GroundTemplate = groundTemplate(world.content, library, base, hero);
    if (cached === undefined || !made.waiting) templates.set(key, made);
    return cached !== undefined && made.waiting ? cached : made;
  };

  const lightFor = (world: World, ground: GroundItem): LootLight | null => {
    const marker: MarkerChoice = markerFor(world.content, world.zone, ground);
    const seed: number = (Math.abs(ground.id) * LOOT.lightSeedStep) % 1;
    switch (marker.kind) {
      case 'none':
        return null;
      case 'bolt':
        return lights.add('bolt', '', 0, seed);
      case 'glow':
        return lights.add('glow', marker.color, 0, seed);
      case 'shaft':
        break;
    }
    return lights.add('shaft', marker.color, marker.step, seed);
  };

  const build = (world: World, ground: GroundItem): LootEntry => {
    const group: Group = new Group();
    scene.add(group);
    if (ground.content.kind === 'gold') {
      const stack: Object3D = coinStack();
      stack.scale.setScalar(LOOT.coinScale);
      group.add(stack);
      return { kind: 'gold', group };
    }
    const base: ItemBaseDef | null = baseFor(world, ground);
    if (ground.find !== null && keptAsKeepsake(base)) {
      const keepsake: Keepsake = createKeepsake();
      group.add(keepsake.group);
      return { kind: 'keepsake', group, keepsake, light: lightFor(world, ground) };
    }
    const shadow: Mesh = contactShadow();
    shadow.position.y += world.zone.floorHeight;
    group.add(shadow);
    const pivot: Group = new Group();
    pivot.rotation.order = 'YXZ';
    pivot.position.y = world.zone.floorHeight;
    group.add(pivot);
    if (base === null) return { kind: 'model', group, pivot, shadow, footprint: 1, yaw: 0, waiting: false, light: lightFor(world, ground) };
    const template: GroundTemplate = templateFor(world, base);
    pivot.add(template.model.clone(true));
    return { kind: 'model', group, pivot, shadow, footprint: template.footprint, yaw: seededYaw(ground.id, base.ground.yawJitter), waiting: template.waiting, light: lightFor(world, ground) };
  };

  const release = (entry: LootEntry): void => {
    switch (entry.kind) {
      case 'gold':
        entry.group.removeFromParent();
        break;
      case 'model':
        entry.light?.release();
        entry.group.removeFromParent();
        break;
      case 'keepsake':
        entry.light?.release();
        entry.keepsake.dispose();
        entry.group.removeFromParent();
        break;
    }
  };

  return {
    standIns(world: World): Object3D[] {
      const finds: Object3D[] = zoneFinds(world).flatMap((base: ItemBaseDef): Object3D[] => {
        if (keptAsKeepsake(base)) return [];
        const template: GroundTemplate = templateFor(world, base);
        return template.waiting ? [] : [template.model.clone(true)];
      });
      return [coinStack(), contactShadow(), keepsakeStandIn.group, ...finds, ...randomDropStandIns(world, dropLooks), ...lights.standIns()];
    },
    async dropStandIns(world: World, pacer: FramePacer): Promise<Object3D[]> {
      const made: Object3D[] = [];
      await workPaced(
        droppable(world.content),
        (base: ItemBaseDef): void => {
          const template: GroundTemplate = templateFor(world, base);
          if (!template.waiting) made.push(template.model);
        },
        pacer,
      );
      const fresh: Object3D[] = newLooks(made);
      dropLooks.remember(fresh);
      return randomDropStandIns(world, dropLooks);
    },
    sync(world: World, extra: readonly GroundItem[] = []): void {
      const dt: number = lastTime === null ? 0 : Math.min(LOOT.longestFrame, Math.max(0, world.time - lastTime));
      lastTime = world.time;
      if (lastZone !== world.zone.id) {
        lights.clear();
        lastZone = world.zone.id;
      }
      const seen: Set<number> = new Set<number>();
      for (const ground of extra.length === 0 ? world.ground : [...world.ground, ...extra]) {
        seen.add(ground.id);
        let entry: LootEntry | undefined = entries.get(ground.id);
        if (entry?.kind === 'model' && entry.waiting) {
          const base: ItemBaseDef | null = baseFor(world, ground);
          if (base !== null && !templateFor(world, base).waiting) {
            release(entry);
            entry = undefined;
          }
        }
        if (entry === undefined) {
          entry = build(world, ground);
          entries.set(ground.id, entry);
        }
        const t: number = Math.min(1, ground.age / LOOT.tossTime);
        const x: number = ground.from.x + (ground.pos.x - ground.from.x) * t;
        const z: number = ground.from.z + (ground.pos.z - ground.from.z) * t;
        entry.group.position.set(x, tossOffset(ground.age) + standLift(world.zone, world.content.props, x, z), z);
        const landed: boolean = ground.age > LOOT.tossTime;
        if (entry.kind !== 'gold' && entry.light !== null) {
          entry.light.place(ground.pos.x, world.zone.floorHeight + standLift(world.zone, world.content.props, ground.pos.x, ground.pos.z), ground.pos.z);
          entry.light.show(landed);
        }
        switch (entry.kind) {
          case 'gold':
          case 'keepsake':
            break;
          case 'model': {
            const remaining: number = (1 - t) * (1 - t);
            const height: number = entry.group.position.y - standLift(world.zone, world.content.props, x, z);
            entry.pivot.rotation.y = entry.yaw;
            entry.pivot.rotation.x = remaining * LOOT.tumbleTurns * FULL_TURN;
            entry.shadow.position.y = world.zone.floorHeight - height + CONTACT_SHADOW.lift;
            entry.shadow.scale.setScalar(entry.footprint / (1 + height * LOOT.shadowFallScale));
            break;
          }
        }
      }
      for (const [id, entry] of entries) {
        if (seen.has(id)) continue;
        release(entry);
        entries.delete(id);
      }
      lights.update(world.time, dt);
    },
  };
}
