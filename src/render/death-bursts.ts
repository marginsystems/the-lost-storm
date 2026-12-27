import { Color } from 'three';
import type { Vec2 } from '../../sim/math.ts';
import type { MonsterState, World, WorldEvent } from '../../sim/world/types.ts';
import { fallPieces, fallWisps } from './fall-pieces.ts';
import { type Matter, matterOf } from './struck-matter.ts';
import type { Fallen, Later } from './hit-hold.ts';
import { createLater, rippleDelays } from './hit-hold.ts';
import type { BurstOptions } from './particles.ts';
import type { Scatter } from './spark-spray.ts';

export const FALL = {
  bigFrom: 1.5,
  bigFull: 4,
  bigLight: 26,
  bigHeight: 1.5,
  bigRing: 1.2,
  ringRadius: 2.2,
  ringTime: 0.3,
  dustTint: 0x8d8f98,
  dustShare: 0.75,
  dustLight: 0.4,
  playerShake: 0.6,
  heroMaterial: 'flesh',
  burnEmbers: 22,
  burnFlames: 14,
  burnLight: 22,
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
  bossLight: 70,
  bossHeight: 2.4,
  bossRing: 9,
  bossRingTime: 0.95,
  bossMotes: 46,
  bossShake: 0.5,
  emberTint: 0xff7a1a,
  flameTint: 0xffd27a,
  lightningTint: 0x9be1ff,
  waterTint: 0xc4eeff,
  shadowTint: 0xa58cf0,
} as const;

export type DeathElement = 'none' | 'burn' | 'lightning' | 'water' | 'shadow';

const EMBER: Color = new Color(FALL.emberTint);
const FLAME: Color = new Color(FALL.flameTint);
const LIGHTNING: Color = new Color(FALL.lightningTint);
const WATER: Color = new Color(FALL.waterTint);
const SHADOW: Color = new Color(FALL.shadowTint);
const DUST: Color = new Color(FALL.dustTint);

export function deathElementOf(event: Extract<WorldEvent, { type: 'damage' }>): DeathElement {
  if (event.burn || event.skill.burn !== null) return 'burn';
  if (event.skill.vfx.shadow !== null) return 'shadow';
  if (event.skill.vfx.water !== null) return 'water';
  if (event.skill.vfx.lightning !== null) return 'lightning';
  return 'none';
}

export interface DeathBurstDeps {
  readonly spray: (x: number, y: number, z: number, color: Color, count: number, overrides: Partial<BurstOptions>) => void;
  readonly ring: (x: number, z: number, radius: number, color: Color, duration: number) => void;
  readonly flashLight: (x: number, y: number, z: number, color: Color, intensity: number) => void;
  readonly colorOf: (hex: string) => Color;
  readonly trauma: (amount: number) => void;
  readonly scatter: Scatter;
  readonly density: () => number;
  readonly bone: Color;
}

export interface DeathBursts {
  handle(events: readonly WorldEvent[], world: World): void;
  update(dt: number): void;
  clear(): void;
}

interface Fall {
  readonly pos: Vec2;
  readonly direction: Vec2;
  readonly material: Matter;
  readonly tint: Color;
  readonly big: number;
  readonly element: DeathElement;
  readonly elite: boolean;
  readonly boss: boolean;
}

export function plainFallColor(tint: Color, big: number): Color {
  return tint.clone().lerp(DUST, FALL.dustShare * (1 - big)).multiplyScalar(FALL.dustLight + (1 - FALL.dustLight) * big);
}

function ringLook(element: DeathElement, tint: Color, big: number): { readonly color: Color; readonly duration: number } {
  if (element === 'burn') return { color: EMBER, duration: FALL.burnRingTime };
  if (element === 'lightning') return { color: LIGHTNING, duration: FALL.lightningRingTime };
  if (element === 'water') return { color: WATER, duration: FALL.waterRingTime };
  if (element === 'shadow') return { color: SHADOW, duration: FALL.shadowRingTime };
  return { color: plainFallColor(tint, big), duration: FALL.ringTime };
}

export function blowShare(amount: number, maxLife: number): number {
  return maxLife > 0 ? Math.max(0, amount) / maxLife : 0;
}

export function bigBurst(share: number): number {
  return Math.min(1, Math.max(0, (share - FALL.bigFrom) / (FALL.bigFull - FALL.bigFrom)));
}

export function createDeathBursts(deps: DeathBurstDeps): DeathBursts {
  const falls: Later<Fall> = createLater<Fall>();
  const { spray, ring, flashLight, scatter, density, bone } = deps;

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

  const drawBoss = (pos: Vec2, tint: Color): void => {
    flashLight(pos.x, FALL.bossHeight, pos.z, tint, FALL.bossLight);
    ring(pos.x, pos.z, FALL.bossRing, tint, FALL.bossRingTime);
    spray(pos.x, 1.4, pos.z, tint, FALL.bossMotes, { speed: { min: 0.8, max: 5 }, lift: { min: 2.5, max: 9 }, life: { min: 0.9, max: 1.9 }, size: { min: 0.16, max: 0.5 }, gravity: -1.1, drag: 1.4, jitter: 0.8 });
    deps.trauma(FALL.bossShake);
  };

  const draw = (fall: Fall): void => {
    const { pos, direction, material, tint, big, element, elite, boss } = fall;
    scatter(pos.x, pos.z, [...fallPieces({ x: pos.x, z: pos.z, dirX: direction.x, dirZ: direction.z, material, big }, density(), Math.random), ...fallWisps(pos.x, pos.z, tint.getHex(), density(), Math.random)]);
    const ringScale: number = 1 + FALL.bigRing * big + (elite ? FALL.eliteRingBoost : 0);
    const wave = ringLook(element, tint, big);
    ring(pos.x, pos.z, FALL.ringRadius * ringScale, wave.color, wave.duration);
    drawElement(pos, element);
    if (elite) {
      spray(pos.x, 1.3, pos.z, tint, FALL.eliteSparks, { speed: { min: 1.5, max: 5.5 }, lift: { min: 3, max: 8.5 }, life: { min: 0.45, max: 0.95 }, size: { min: 0.25, max: 0.55 }, gravity: -0.8, drag: 1.2, jitter: 0.5 });
    }
    if (boss) drawBoss(pos, tint);
    else if (big > 0) flashLight(pos.x, FALL.bigHeight, pos.z, tint, FALL.bigLight * big);
  };

  return {
    handle(events: readonly WorldEvent[], world: World): void {
      const shares: Map<number, number> = new Map<number, number>();
      const elements: Map<number, DeathElement> = new Map<number, DeathElement>();
      const fallen: Fallen[] = [];
      let monstersById: Map<number, MonsterState> | null = null;
      const monsterOf = (id: number): MonsterState | undefined => {
        if (monstersById === null) {
          monstersById = new Map<number, MonsterState>();
          for (const candidate of world.monsters) monstersById.set(candidate.id, candidate);
        }
        return monstersById.get(id);
      };
      for (const event of events) {
        if (event.type === 'damage' && event.killed && event.targetTeam === 'monster') {
          const monster: MonsterState | undefined = monsterOf(event.targetId);
          shares.set(event.targetId, Math.max(shares.get(event.targetId) ?? 0, blowShare(event.amount, monster?.maxLife ?? 0)));
          const element: DeathElement = deathElementOf(event);
          if (element !== 'none') elements.set(event.targetId, element);
        }
        if (event.type !== 'death') continue;
        if (event.team === 'player') {
          if (event.actorId === world.player.id) deps.trauma(FALL.playerShake);
          scatter(event.pos.x, event.pos.z, fallPieces({ x: event.pos.x, z: event.pos.z, dirX: event.direction.x, dirZ: event.direction.z, material: FALL.heroMaterial, big: 1 }, density(), Math.random));
          continue;
        }
        fallen.push({ id: event.actorId, pos: event.pos });
      }
      const delays: ReadonlyMap<number, number> = rippleDelays(fallen, world.player.pos);
      for (const event of events) {
        if (event.type !== 'death' || event.team === 'player') continue;
        const monster: MonsterState | undefined = monsterOf(event.actorId);
        const material: Matter = matterOf(world, event.actorId, 'bone');
        const tint: Color = material === 'storm' ? deps.colorOf(world.content.moments.hostileTint) : monster === undefined ? bone : deps.colorOf(monster.def.color);
        const killedBy: DeathElement = elements.get(event.actorId) ?? 'none';
        const element: DeathElement = killedBy !== 'none' ? killedBy : monster !== undefined && monster.burn !== null ? 'burn' : 'none';
        const boss: boolean = monster !== undefined && monster.def.boss !== null;
        const elite: boolean = boss || (monster !== undefined && monster.def.mods.length > 0);
        falls.add(delays.get(event.actorId) ?? 0, { pos: event.pos, direction: event.direction, material, tint, big: bigBurst(shares.get(event.actorId) ?? 0), element, elite, boss });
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
