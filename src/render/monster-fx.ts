import type { Color } from 'three';
import type { MonsterModDef } from '../../sim/content/combat-types.ts';
import type { MonsterState, World } from '../../sim/world/types.ts';
import type { BurstOptions } from './particles.ts';

export const MONSTER_FX = {
  aggroEliteSparks: 16,
  aggroHeight: 1.35,
  aggroRing: 1.9,
  aggroBossRing: 3.1,
  aggroRingTime: 0.38,
  aggroLight: 16,
  aggroBossLight: 28,
  eliteRange: 22,
  eliteRate: 5,
  eliteHeight: 1.15,
  eliteSpread: 0.45,
  shedHeight: 1.3,
  shedSpread: 0.48,
} as const;

const SHED_MOTE: Partial<BurstOptions> = {
  speed: { min: 1.1, max: 3.4 },
  lift: { min: 0.5, max: 2.6 },
  life: { min: 0.18, max: 0.46 },
  size: { min: 0.14, max: 0.34 },
  gravity: -0.4,
  drag: 2.2,
  jitter: 0.5,
};

export type EliteMood = 'fire' | 'storm' | 'frost' | 'mend' | 'swift' | 'aura';

export interface MonsterFxDeps {
  readonly spray: (x: number, y: number, z: number, color: Color, count: number, overrides: Partial<BurstOptions>) => void;
  readonly ring: (x: number, z: number, radius: number, color: Color, duration: number) => void;
  readonly flashLight: (x: number, y: number, z: number, color: Color, intensity: number) => void;
  readonly colorOf: (hex: string) => Color;
}

export interface MonsterFx {
  onAggro(monster: MonsterState, world: World): void;
  update(dt: number, world: World): void;
  clear(): void;
}

export function primaryMod(monster: MonsterState, world: World): MonsterModDef | null {
  for (const id of monster.def.mods) {
    const mod: MonsterModDef | undefined = world.content.monsterMods.get(id);
    if (mod !== undefined) return mod;
  }
  return null;
}

export function moodOf(mod: MonsterModDef): EliteMood {
  if (mod.trail !== null || mod.deathSkill !== null) return 'fire';
  if (mod.element?.type === 'storm') return 'storm';
  if (mod.element?.type === 'frost') return 'frost';
  if (mod.regen > 0) return 'mend';
  if (mod.speedScale > 1.2) return 'swift';
  return 'aura';
}

function moteOptions(mood: EliteMood): Partial<BurstOptions> {
  switch (mood) {
    case 'fire':
      return { speed: { min: 0.2, max: 1.1 }, lift: { min: 1.6, max: 3.4 }, life: { min: 0.35, max: 0.75 }, size: { min: 0.14, max: 0.32 }, gravity: -1.2, drag: 1.2, jitter: 0.45 };
    case 'storm':
      return { speed: { min: 1.2, max: 3.2 }, lift: { min: 0.4, max: 2.2 }, life: { min: 0.14, max: 0.3 }, size: { min: 0.14, max: 0.28 }, gravity: 0, drag: 2.6, jitter: 0.55 };
    case 'frost':
      return { speed: { min: 0.1, max: 0.7 }, lift: { min: -0.4, max: 0.5 }, life: { min: 0.5, max: 1 }, size: { min: 0.18, max: 0.38 }, gravity: 0.6, drag: 1.8, jitter: 0.35 };
    case 'mend':
      return { speed: { min: 0.1, max: 0.5 }, lift: { min: 1.2, max: 2.6 }, life: { min: 0.45, max: 0.85 }, size: { min: 0.16, max: 0.34 }, gravity: -0.8, drag: 1.4, jitter: 0.3 };
    case 'swift':
      return { speed: { min: 0.8, max: 2.2 }, lift: { min: 0.2, max: 1.1 }, life: { min: 0.2, max: 0.42 }, size: { min: 0.14, max: 0.3 }, gravity: 0, drag: 2.4, jitter: 0.3 };
    case 'aura':
      return { speed: { min: 0.2, max: 0.9 }, lift: { min: 0.8, max: 2.2 }, life: { min: 0.38, max: 0.75 }, size: { min: 0.18, max: 0.38 }, gravity: -0.5, drag: 1.6, jitter: 0.35 };
  }
  return {};
}

export function createMonsterFx(deps: MonsterFxDeps, random: () => number = Math.random): MonsterFx {
  const owed: Map<number, number> = new Map<number, number>();
  const shedOwed: Map<number, number> = new Map<number, number>();
  const rangeSq: number = MONSTER_FX.eliteRange * MONSTER_FX.eliteRange;

  const emitMotes = (monster: MonsterState, count: number, color: Color, baseSpread: number, baseHeight: number, options: Partial<BurstOptions>): void => {
    const radius: number = Math.max(baseSpread, monster.radius);
    for (let index: number = 0; index < count; index += 1) {
      const angle: number = random() * Math.PI * 2;
      const reach: number = radius * (0.4 + random() * 0.6);
      const height: number = 0.35 + random() * baseHeight * monster.def.scale;
      deps.spray(monster.pos.x + Math.sin(angle) * reach, height, monster.pos.z + Math.cos(angle) * reach, color, 1, options);
    }
  };

  return {
    onAggro(monster: MonsterState, world: World): void {
      const mod: MonsterModDef | null = primaryMod(monster, world);
      const boss: boolean = monster.def.boss !== null;
      if (!boss && mod === null) return;
      const color: Color = deps.colorOf(mod?.color ?? monster.def.color);
      deps.ring(monster.pos.x, monster.pos.z, boss ? MONSTER_FX.aggroBossRing : MONSTER_FX.aggroRing, color, MONSTER_FX.aggroRingTime);
      deps.spray(monster.pos.x, MONSTER_FX.aggroHeight, monster.pos.z, color, MONSTER_FX.aggroEliteSparks, { speed: { min: 1.2, max: 4.5 }, lift: { min: 1.8, max: 5.2 }, life: { min: 0.3, max: 0.7 }, size: { min: 0.2, max: 0.46 }, gravity: -0.8, drag: 1.8, jitter: 0.45 });
      deps.flashLight(monster.pos.x, MONSTER_FX.aggroHeight, monster.pos.z, color, boss ? MONSTER_FX.aggroBossLight : MONSTER_FX.aggroLight);
    },
    update(dt: number, world: World): void {
      const active: Set<number> = new Set<number>();
      const activeShed: Set<number> = new Set<number>();
      const px: number = world.player.pos.x;
      const pz: number = world.player.pos.z;
      for (const monster of world.monsters) {
        if (!monster.alive) continue;
        const hasMods: boolean = monster.def.mods.length > 0;
        const sheds: boolean = monster.def.shed > 0;
        if (!hasMods && !sheds) continue;
        const dx: number = monster.pos.x - px;
        const dz: number = monster.pos.z - pz;
        if (dx * dx + dz * dz > rangeSq) continue;
        if (hasMods) {
          const mod: MonsterModDef | null = primaryMod(monster, world);
          if (mod !== null) {
            active.add(monster.id);
            const next: number = (owed.get(monster.id) ?? 0) + MONSTER_FX.eliteRate * dt;
            const due: number = Math.floor(next);
            owed.set(monster.id, next - due);
            if (due > 0) emitMotes(monster, due, deps.colorOf(mod.color), MONSTER_FX.eliteSpread, MONSTER_FX.eliteHeight, moteOptions(moodOf(mod)));
          }
        }
        if (sheds) {
          activeShed.add(monster.id);
          const next: number = (shedOwed.get(monster.id) ?? 0) + monster.def.shed * dt;
          const due: number = Math.floor(next);
          shedOwed.set(monster.id, next - due);
          if (due > 0) emitMotes(monster, due, deps.colorOf(monster.def.color), MONSTER_FX.shedSpread, MONSTER_FX.shedHeight, SHED_MOTE);
        }
      }
      for (const id of owed.keys()) {
        if (!active.has(id)) owed.delete(id);
      }
      for (const id of shedOwed.keys()) {
        if (!activeShed.has(id)) shedOwed.delete(id);
      }
    },
    clear(): void {
      owed.clear();
      shedOwed.clear();
    },
  };
}
