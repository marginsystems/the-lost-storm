import { Color } from 'three';
import { heldLook } from '../../sim/world/character.ts';
import type { EmpowerState, ProjectileState, World, WorldEvent } from '../../sim/world/types.ts';
import type { BurstOptions } from './particles.ts';
import type { ShotTint } from './projectile-views.ts';
import { dripsDue } from './soak-look.ts';
import { STORM_BOLTS } from './storm-bolts.ts';

export const STORM_VEIL = {
  wakeHeight: 0.9,
  wakeMotes: 3,
  veilBurst: 22,
  veilLight: 40,
  veilLift: 0.45,
  veilWake: 1.6,
  veilCore: 0.35,
  veilMoteRate: 16,
  veilOnsetMotes: 34,
  veilOnsetLight: 60,
} as const;

export interface VeilKit {
  readonly spray: (x: number, y: number, z: number, color: Color, count: number, overrides: Partial<BurstOptions>) => void;
  readonly flashLight: (x: number, y: number, z: number, color: Color, intensity: number) => void;
  readonly colorOf: (hex: string) => Color;
}

export interface StormVeil {
  shot(projectile: ProjectileState): void;
  shotEnd(event: Extract<WorldEvent, { type: 'projectile_end' }>): void;
  update(dt: number, world: World): void;
  tintOf(projectileId: number): ShotTint | null;
  clear(): void;
}

export function createStormVeil(kit: VeilKit): StormVeil {
  const veiledShots: Map<number, ShotTint> = new Map<number, ShotTint>();
  const veil: { color: Color | null; spark: Color; core: Color; wake: Color; skills: Set<string>; heroId: number } = { color: null, spark: new Color(), core: new Color(), wake: new Color(), skills: new Set<string>(), heroId: -1 };
  const white: Color = new Color(1, 1, 1);

  const readVeil = (world: World): void => {
    const was: boolean = veil.color !== null;
    const held: EmpowerState | undefined = world.player.powers.empowers.find((entry: EmpowerState): boolean => entry.look !== null);
    veil.heroId = world.player.id;
    veil.skills.clear();
    veil.color = held?.look === undefined || held.look === null ? null : kit.colorOf(held.look.color);
    if (veil.color === null) return;
    veil.spark.copy(veil.color).lerp(white, STORM_VEIL.veilLift);
    veil.wake.copy(veil.color).multiplyScalar(STORM_VEIL.veilWake);
    veil.core.copy(veil.color).lerp(white, STORM_VEIL.veilCore);
    for (const skill of world.player.skills) if (skill !== null && heldLook(world, skill.id) !== null) veil.skills.add(skill.id);
    if (was) return;
    const hero = world.player;
    kit.spray(hero.pos.x, STORM_VEIL.wakeHeight, hero.pos.z, veil.spark, STORM_VEIL.veilOnsetMotes, { speed: { min: 1.5, max: 4 }, lift: { min: 1, max: 3.5 }, life: { min: 0.5, max: 0.95 }, size: { min: 0.25, max: 0.5 }, gravity: -0.4, drag: 1.2, jitter: 0.4 });
    kit.flashLight(hero.pos.x, STORM_BOLTS.bodyHeight, hero.pos.z, veil.wake, STORM_VEIL.veilOnsetLight);
  };

  const onShot = (projectile: ProjectileState): void => {
    if (veil.color === null || projectile.ownerId !== veil.heroId || !veil.skills.has(projectile.skill.id)) return;
    veiledShots.set(projectile.id, { core: veil.core.clone(), glow: veil.wake.clone() });
  };

  const onShotEnd = (event: Extract<WorldEvent, { type: 'projectile_end' }>): void => {
    const tint: ShotTint | undefined = veiledShots.get(event.id);
    if (tint === undefined) return;
    veiledShots.delete(event.id);
    kit.spray(event.pos.x, STORM_VEIL.wakeHeight, event.pos.z, tint.glow, STORM_VEIL.veilBurst, { speed: { min: 1, max: 5 }, lift: { min: 0.5, max: 3 }, life: { min: 0.3, max: 0.7 }, size: { min: 0.3, max: 0.6 } });
    if (event.hit) kit.flashLight(event.pos.x, STORM_VEIL.wakeHeight, event.pos.z, tint.glow, STORM_VEIL.veilLight);
  };

  const updateVeil = (dt: number, world: World): void => {
    readVeil(world);
    for (const [id, tint] of veiledShots) {
      const shot: ProjectileState | undefined = world.projectiles.find((projectile: ProjectileState): boolean => projectile.id === id);
      if (shot === undefined) {
        veiledShots.delete(id);
        continue;
      }
      kit.spray(shot.pos.x, STORM_VEIL.wakeHeight, shot.pos.z, tint.glow, STORM_VEIL.wakeMotes, { speed: { min: 0, max: 0.4 }, lift: { min: 0, max: 0.6 }, life: { min: 0.35, max: 0.7 }, size: { min: 0.35, max: 0.7 }, gravity: 0, drag: 1 });
    }
    if (veil.color === null) return;
    const hero = world.player;
    for (let mote: number = dripsDue(STORM_VEIL.veilMoteRate, dt, Math.random()); mote > 0; mote -= 1) {
      const angle: number = Math.random() * Math.PI * 2;
      kit.spray(hero.pos.x + Math.sin(angle) * hero.radius, STORM_BOLTS.bodyHeight * Math.random(), hero.pos.z + Math.cos(angle) * hero.radius, veil.spark, 1, { speed: { min: 0, max: 0.2 }, lift: { min: 0.4, max: 1 }, life: { min: 0.5, max: 0.9 }, size: { min: 0.18, max: 0.36 }, gravity: -0.3, drag: 0.5, jitter: 0.1 });
    }
  };

  return {
    shot: onShot,
    shotEnd: onShotEnd,
    update: updateVeil,
    tintOf(projectileId: number): ShotTint | null {
      return veiledShots.get(projectileId) ?? null;
    },
    clear(): void {
      veiledShots.clear();
    },
  };
}
