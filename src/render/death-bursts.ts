import { Color } from 'three';
import type { BodyMaterial } from '../../sim/content/types.ts';
import type { Vec2 } from '../../sim/math.ts';
import type { MonsterState, World, WorldEvent } from '../../sim/world/types.ts';
import type { Fallen, Later } from './hit-hold.ts';
import { createLater, rippleDelays } from './hit-hold.ts';
import type { BurstOptions } from './particles.ts';

export const FALL = {
  bigFrom: 1.5,
  bigFull: 4,
  bigSparks: 34,
  bigLight: 26,
  bigHeight: 1.5,
  bigRing: 1.2,
  ringRadius: 2.2,
  ringTime: 0.3,
  playerShake: 0.6,
  burnEmbers: 22,
  burnFlames: 14,
  burnLight: 22,
  burnRing: 2.6,
  burnRingTime: 0.38,
  lightningSparks: 20,
  lightningLight: 24,
  lightningRingTime: 0.28,
  waterDrops: 22,
  waterLight: 16,
  waterRingTime: 0.36,
  shadowWisps: 20,
  shadowLight: 16,
  shadowRingTime: 0.42,
  eliteSparks: 16,
  eliteRingBoost: 0.35,
  chitinTint: 0x6b563e,
  armourTint: 0xffd28a,
  fleshTint: 0x8a2822,
  emberTint: 0xff7a1a,
  flameTint: 0xffd27a,
  lightningTint: 0x9be1ff,
  waterTint: 0xc4eeff,
  shadowTint: 0xa58cf0,
} as const;

export type DeathElement = 'none' | 'burn' | 'lightning' | 'water' | 'shadow';

const CHITIN: Color = new Color(FALL.chitinTint);
const ARMOUR: Color = new Color(FALL.armourTint);
const FLESH: Color = new Color(FALL.fleshTint);
const EMBER: Color = new Color(FALL.emberTint);
const FLAME: Color = new Color(FALL.flameTint);
const LIGHTNING: Color = new Color(FALL.lightningTint);
const WATER: Color = new Color(FALL.waterTint);
const SHADOW: Color = new Color(FALL.shadowTint);

export function deathElementOf(event: Extract<WorldEvent, { type: 'damage' }>): DeathElement {
  if (event.burn || event.skill.burn !== null) return 'burn';
  if (event.skill.vfx.shadow !== null) return 'shadow';
  if (event.skill.vfx.water !== null) return 'water';
  if (event.skill.vfx.lightning !== null) return 'lightning';
  return 'none';
}

export function debrisColor(material: BodyMaterial | null, bone: Color): Color {
  if (material === null) return bone;
  switch (material) {
    case 'bone':
      return bone;
    case 'chitin':
      return CHITIN;
    case 'armour':
      return ARMOUR;
    case 'hide':
    case 'flesh':
      return FLESH;
  }
  return bone;
}

export interface DeathBurstDeps {
  readonly spray: (x: number, y: number, z: number, color: Color, count: number, overrides: Partial<BurstOptions>) => void;
  readonly ring: (x: number, z: number, radius: number, color: Color, duration: number) => void;
  readonly flashLight: (x: number, y: number, z: number, color: Color, intensity: number) => void;
  readonly colorOf: (hex: string) => Color;
  readonly trauma: (amount: number) => void;
  readonly bone: Color;
  readonly blood: Color;
}

export interface DeathBursts {
  handle(events: readonly WorldEvent[], world: World): void;
  update(dt: number): void;
  clear(): void;
}

interface Fall {
  readonly pos: Vec2;
  readonly direction: Vec2;
  readonly debris: Color;
  readonly tint: Color;
  readonly big: number;
  readonly element: DeathElement;
  readonly elite: boolean;
}

function ringLook(element: DeathElement, tint: Color): { readonly color: Color; readonly duration: number } {
  if (element === 'burn') return { color: EMBER, duration: FALL.burnRingTime };
  if (element === 'lightning') return { color: LIGHTNING, duration: FALL.lightningRingTime };
  if (element === 'water') return { color: WATER, duration: FALL.waterRingTime };
  if (element === 'shadow') return { color: SHADOW, duration: FALL.shadowRingTime };
  return { color: tint, duration: FALL.ringTime };
}

export function blowShare(amount: number, maxLife: number): number {
  return maxLife > 0 ? Math.max(0, amount) / maxLife : 0;
}

export function bigBurst(share: number): number {
  return Math.min(1, Math.max(0, (share - FALL.bigFrom) / (FALL.bigFull - FALL.bigFrom)));
}

export function createDeathBursts(deps: DeathBurstDeps): DeathBursts {
  const falls: Later<Fall> = createLater<Fall>();
  const { spray, ring, flashLight, bone } = deps;

  const drawElement = (pos: Vec2, element: DeathElement): void => {
    switch (element) {
      case 'burn':
        spray(pos.x, 1.1, pos.z, EMBER, FALL.burnEmbers, { speed: { min: 1.5, max: 6.5 }, lift: { min: 3, max: 9 }, life: { min: 0.45, max: 1.05 }, size: { min: 0.14, max: 0.34 }, gravity: -1.4, drag: 1.1, jitter: 0.65 });
        spray(pos.x, 0.9, pos.z, FLAME, FALL.burnFlames, { speed: { min: 0.4, max: 2.8 }, lift: { min: 2.4, max: 6.2 }, life: { min: 0.28, max: 0.6 }, size: { min: 0.45, max: 0.95 }, gravity: -2, drag: 1.5, jitter: 0.4 });
        flashLight(pos.x, FALL.bigHeight, pos.z, EMBER, FALL.burnLight);
        return;
      case 'lightning':
        spray(pos.x, 1.25, pos.z, LIGHTNING, FALL.lightningSparks, { speed: { min: 3.5, max: 11 }, lift: { min: 2, max: 7.5 }, life: { min: 0.18, max: 0.42 }, size: { min: 0.12, max: 0.28 }, gravity: 8, drag: 2.4, jitter: 0.9 });
        flashLight(pos.x, FALL.bigHeight, pos.z, LIGHTNING, FALL.lightningLight);
        return;
      case 'water':
        spray(pos.x, 1.05, pos.z, WATER, FALL.waterDrops, { speed: { min: 2, max: 7.5 }, lift: { min: 2.5, max: 7.5 }, life: { min: 0.35, max: 0.8 }, size: { min: 0.18, max: 0.42 }, gravity: 7, drag: 1.8, jitter: 0.45 });
        flashLight(pos.x, FALL.bigHeight, pos.z, WATER, FALL.waterLight);
        return;
      case 'shadow':
        spray(pos.x, 1.15, pos.z, SHADOW, FALL.shadowWisps, { speed: { min: 0.8, max: 4 }, lift: { min: 2.2, max: 6.5 }, life: { min: 0.45, max: 1 }, size: { min: 0.3, max: 0.72 }, gravity: -1.6, drag: 1.3, jitter: 0.6 });
        flashLight(pos.x, FALL.bigHeight, pos.z, SHADOW, FALL.shadowLight);
        return;
      case 'none':
        return;
    }
  };

  const draw = (fall: Fall): void => {
    const { pos, direction, debris, tint, big, element, elite } = fall;
    spray(pos.x, 1.1, pos.z, debris, 26, { dirX: direction.x, dirZ: direction.z, spread: 2.4, speed: { min: 3, max: 12 }, lift: { min: 2, max: 9 }, life: { min: 0.4, max: 0.95 }, size: { min: 0.3, max: 0.7 } });
    spray(pos.x, 1.4, pos.z, tint, 18, { speed: { min: 0.5, max: 3 }, lift: { min: 2, max: 7 }, life: { min: 0.5, max: 1.1 }, gravity: -2, size: { min: 0.35, max: 0.9 } });
    const ringScale: number = 1 + FALL.bigRing * big + (elite ? FALL.eliteRingBoost : 0);
    const wave = ringLook(element, tint);
    ring(pos.x, pos.z, FALL.ringRadius * ringScale, wave.color, wave.duration);
    drawElement(pos, element);
    if (elite) {
      spray(pos.x, 1.3, pos.z, tint, FALL.eliteSparks, { speed: { min: 1.5, max: 5.5 }, lift: { min: 3, max: 8.5 }, life: { min: 0.45, max: 0.95 }, size: { min: 0.25, max: 0.55 }, gravity: -0.8, drag: 1.2, jitter: 0.5 });
    }
    if (big <= 0) return;
    spray(pos.x, FALL.bigHeight, pos.z, debris, Math.round(FALL.bigSparks * big), { dirX: direction.x, dirZ: direction.z, spread: 1.2, speed: { min: 6, max: 18 }, lift: { min: 1, max: 7 }, life: { min: 0.3, max: 0.8 }, size: { min: 0.25, max: 0.6 } });
    flashLight(pos.x, FALL.bigHeight, pos.z, tint, FALL.bigLight * big);
  };

  return {
    handle(events: readonly WorldEvent[], world: World): void {
      const shares: Map<number, number> = new Map<number, number>();
      const elements: Map<number, DeathElement> = new Map<number, DeathElement>();
      const fallen: Fallen[] = [];
      for (const event of events) {
        if (event.type === 'damage' && event.killed && event.targetTeam === 'monster') {
          const monster: MonsterState | undefined = world.monsters.find((candidate: MonsterState): boolean => candidate.id === event.targetId);
          shares.set(event.targetId, Math.max(shares.get(event.targetId) ?? 0, blowShare(event.amount, monster?.maxLife ?? 0)));
          const element: DeathElement = deathElementOf(event);
          if (element !== 'none') elements.set(event.targetId, element);
        }
        if (event.type !== 'death') continue;
        if (event.team === 'player') {
          if (event.actorId === world.player.id) deps.trauma(FALL.playerShake);
          spray(event.pos.x, 1.2, event.pos.z, deps.blood, 50, { speed: { min: 2, max: 9 }, lift: { min: 2, max: 9 }, life: { min: 0.4, max: 1 } });
          continue;
        }
        fallen.push({ id: event.actorId, pos: event.pos });
      }
      const delays: ReadonlyMap<number, number> = rippleDelays(fallen, world.player.pos);
      for (const event of events) {
        if (event.type !== 'death' || event.team === 'player') continue;
        const monster: MonsterState | undefined = world.monsters.find((candidate: MonsterState): boolean => candidate.id === event.actorId);
        const tint: Color = monster === undefined ? bone : deps.colorOf(monster.def.color);
        const debris: Color = debrisColor(monster?.def.bodyMaterial ?? null, bone);
        const killedBy: DeathElement = elements.get(event.actorId) ?? 'none';
        const element: DeathElement = killedBy !== 'none' ? killedBy : monster !== undefined && monster.burn !== null ? 'burn' : 'none';
        const elite: boolean = monster !== undefined && (monster.def.mods.length > 0 || monster.def.boss !== null);
        falls.add(delays.get(event.actorId) ?? 0, { pos: event.pos, direction: event.direction, debris, tint, big: bigBurst(shares.get(event.actorId) ?? 0), element, elite });
      }
      for (const fall of falls.take(0)) draw(fall);
    },
    update(dt: number): void {
      for (const fall of falls.take(dt)) draw(fall);
    },
    clear(): void {
      falls.clear();
    },
  };
}
