import { Color, type Object3D, type Vector3 } from 'three';
import type { ActionState, MonsterState } from '../../sim/world/types.ts';
import { heldBlade, type Blade } from './blade-sampler.ts';
import { createBladeTrail, type BladeTrail } from './blade-trail.ts';
import type { RigInstance } from './character-loader.ts';
import { heft } from './effect-kit.ts';
import { TELEGRAPH } from './effects-palette.ts';
import { createWeaponGleam, type WeaponGleam } from './weapon-gleam.ts';
import { createWeaponPath, type WeaponPath } from './weapon-path.ts';

export const MONSTER_WEAPONS = {
  signal: 0.47,
  signalShare: 0.88,
  sweepBefore: 0.16,
  sweepAfter: 0.13,
  danger: 0.58,
  weight: 0.68,
  spares: 8,
} as const;

interface Stroke {
  readonly trail: BladeTrail;
  readonly gleam: WeaponGleam;
  readonly motion: WeaponPath;
}

interface Swing {
  readonly stroke: Stroke;
  readonly blade: Blade;
  readonly rig: RigInstance;
  readonly color: Color;
  readonly skill: string;
  time: number;
  active: boolean;
  tracing: boolean;
}

type Fighter = Pick<MonsterState, 'id' | 'alive' | 'action'>;

export interface MonsterWeapons {
  show(monster: Fighter, rig: RigInstance): void;
  finish(dt: number): void;
  tip(this: void, id: number): Vector3 | null;
  drew(id: number): boolean;
  clear(): void;
}

function makeStroke(parent: Object3D): Stroke {
  const trail: BladeTrail = createBladeTrail();
  const gleam: WeaponGleam = createWeaponGleam();
  parent.add(trail.mesh, gleam.mesh);
  return { trail, gleam, motion: createWeaponPath() };
}

function dispose({ trail, gleam }: Stroke): void {
  trail.dispose();
  gleam.dispose();
}

function sample(swing: Swing, action: ActionState, time: number): void {
  const { blade, stroke, color } = swing;
  const { gleam, motion, trail } = stroke;
  const span: number = Math.min(action.windup * MONSTER_WEAPONS.signalShare, MONSTER_WEAPONS.signal);
  swing.time = time;
  swing.active = true;
  if (time < 0 && span > 0) gleam.signal(blade, color, 1 + time / span);
  else gleam.clear();
  const { delivery } = action.skill;
  const sweeping: boolean = delivery.type === 'arc' || delivery.type === 'nova' || (delivery.type === 'area' && delivery.pushForward);
  if (!sweeping || time < -MONSTER_WEAPONS.sweepBefore || !motion.record(blade, time)) return;
  if (swing.tracing) trail.trace(motion.path.frames);
  else trail.start({ path: motion.path, color, weight: heft(action.skill.shake) * MONSTER_WEAPONS.weight });
  trail.step(0, 1);
  swing.tracing = true;
}

export function createMonsterWeapons(parent: Object3D): MonsterWeapons {
  const swings: Map<number, Swing> = new Map();
  const pool: Stroke[] = [];
  const release = (id: number, swing: Swing): void => {
    swings.delete(id);
    const { stroke } = swing;
    stroke.gleam.clear();
    stroke.trail.clear();
    stroke.motion.reset();
    if (pool.length < MONSTER_WEAPONS.spares) pool.push(stroke);
    else dispose(stroke);
  };

  return {
    show({ id, alive, action }: Fighter, rig: RigInstance): void {
      if (!alive || action === null || action.phase === 'channel' || action.windup <= 0) return;
      const { delivery } = action.skill;
      if (delivery.type === 'nova' && delivery.side === 'allies') return;
      const time: number = action.phase === 'windup' ? -action.timeLeft : action.recovery - action.timeLeft;
      if (time < -MONSTER_WEAPONS.signal || time > MONSTER_WEAPONS.sweepAfter) return;
      const held: Swing | undefined = swings.get(id);
      if (time >= 0 && delivery.type === 'arc' && held?.tracing !== true) return;
      if (held !== undefined && held.rig === rig && held.skill === action.skill.id && held.blade.holder.parent !== null && held.time <= time) {
        sample(held, action, time);
        return;
      }
      if (held !== undefined) release(id, held);
      if (time >= 0) return;
      if (!rig.holding('hand_r')) return;
      const blade: Blade | null = heldBlade(rig);
      if (blade === null) return;
      const stroke: Stroke = pool.pop() ?? makeStroke(parent);
      const color: Color = new Color(action.skill.vfx.color).lerp(TELEGRAPH, MONSTER_WEAPONS.danger);
      const swing: Swing = { blade, rig, stroke, time, color, skill: action.skill.id, active: true, tracing: false };
      swings.set(id, swing);
      sample(swing, action, time);
    },
    finish(dt: number): void {
      for (const [id, swing] of swings) {
        if (swing.active) {
          swing.active = false;
          continue;
        }
        swing.stroke.gleam.clear();
        swing.stroke.trail.step(dt, 1);
        if (!swing.stroke.trail.live()) release(id, swing);
      }
    },
    tip(id: number): Vector3 | null {
      const swing: Swing | undefined = swings.get(id);
      if (swing === undefined || !swing.rig.root.visible || swing.blade.holder.parent === null) return null;
      const { blade } = swing;
      return blade.holder.localToWorld(blade.tip.clone());
    },
    drew: (id: number): boolean => swings.get(id)?.tracing === true,
    clear(): void {
      for (const swing of swings.values()) dispose(swing.stroke);
      for (const stroke of pool) dispose(stroke);
      pool.length = 0;
      swings.clear();
    },
  };
}
