import type { AnimationAction, Object3D } from 'three';
import { Color } from 'three';
import type { SkillDef } from '../../sim/content/types.ts';
import type { ActionState } from '../../sim/world/types.ts';
import { actionClip } from './actor-clips.ts';
import { createBladeContact, type BladeContact } from './blade-contact.ts';
import type { BladeFrame, BladePath } from './blade-path.ts';
import { headAt } from './blade-path.ts';
import type { Blade, BladeSampler } from './blade-sampler.ts';
import { createBladeSampler, heldBlade } from './blade-sampler.ts';
import type { BladeTrail } from './blade-trail.ts';
import { bladeTint, createBladeTrail } from './blade-trail.ts';
import type { ActionClip, RigInstance } from './character-loader.ts';
import { heft } from './effect-kit.ts';
import { charged } from './shockwave.ts';
import type { WeaponGleam } from './weapon-gleam.ts';
import { createWeaponGleam } from './weapon-gleam.ts';
import { createMonsterWeapons, type MonsterWeapons } from './monster-weapons.ts';

export const BLADE_SWINGS = {
  trails: 2,
  weightFloor: 0.35,
} as const;

export interface BladeSwing {
  begin(animation: string): void;
  aim(actorId: number, action: ActionState | null): void;
  step(dt: number): void;
  release(): void;
  clear(): void;
  dispose(): void;
}

export interface BladeSwings {
  readonly monsters: MonsterWeapons;
  join(rig: RigInstance): BladeSwing;
  drew(actorId: number): boolean;
}

interface Running {
  readonly trail: BladeTrail;
  readonly holder: Object3D;
  readonly path: BladePath;
  readonly clip: ActionClip;
  placed: boolean;
}

export function swungSkill(skill: SkillDef): boolean {
  return skill.delivery.type === 'arc';
}

export function createBladeSwings(parent: Object3D): BladeSwings {
  const drawn: Set<number> = new Set<number>();
  const monsters: MonsterWeapons = createMonsterWeapons(parent);
  return {
    monsters,
    drew: (actorId: number): boolean => drawn.has(actorId) || monsters.drew(actorId),
    join(rig: RigInstance): BladeSwing {
      const contact: BladeContact = createBladeContact();
      const sampler: BladeSampler = createBladeSampler(rig);
      const trails: readonly BladeTrail[] = Array.from({ length: BLADE_SWINGS.trails }, (): BladeTrail => createBladeTrail());
      const gleam: WeaponGleam = createWeaponGleam();
      for (const trail of trails) parent.add(trail.mesh);
      parent.add(gleam.mesh);
      const tint: Color = new Color();
      let started: string | null = null;
      let owner: number | null = null;
      let running: Running | null = null;
      let next: number = 0;
      let held: readonly Object3D[] | null = null;
      const watchHand = (dt: number): void => {
        const now: readonly Object3D[] = rig.inHands?.() ?? [];
        const before: readonly Object3D[] = held ?? now;
        held = now;
        const blade: Blade | null = now.every((piece: Object3D): boolean => before.includes(piece)) ? null : heldBlade(rig);
        if (blade !== null && !before.includes(blade.holder)) gleam.start(blade);
        gleam.step(dt);
      };
      const forget = (): void => {
        if (owner !== null) drawn.delete(owner);
      };
      const release = (): void => {
        running?.trail.release();
        running = null;
        forget();
      };
      const start = (animation: string, skill: SkillDef): void => {
        const clip: ActionClip | undefined = actionClip(rig, animation);
        const blade: Blade | null = heldBlade(rig);
        if (blade === null || clip === undefined) return;
        const path: BladePath | null = sampler.path(clip.clip, clip.impactTime, blade);
        const trail: BladeTrail | undefined = trails[next];
        if (path === null || trail === undefined) return;
        next = (next + 1) % trails.length;
        tint.set(skill.vfx.color);
        if (skill.damage.type === 'physical' && skill.vfx.lightning === null) bladeTint(tint, tint);
        trail.start({ path, color: skill.vfx.lightning === null ? tint : charged(tint), weight: heft(skill.shake) });
        contact.begin(path, blade);
        running = { trail, path, clip, holder: blade.holder, placed: false };
        if (owner !== null) drawn.add(owner);
      };
      return {
        begin(animation: string): void {
          started = animation;
        },
        aim(actorId: number, action: ActionState | null): void {
          owner = actorId;
          if (started === null) return;
          const animation: string = started;
          started = null;
          release();
          if (action !== null && swungSkill(action.skill)) start(animation, action.skill);
        },
        step(dt: number): void {
          watchHand(dt);
          if (running !== null) {
            const { trail, path, clip } = running;
            const action: AnimationAction | null = rig.mixer.existingAction(clip.clip);
            if (action === null || running.holder.parent === null || held?.includes(running.holder) !== true || (trail.head() > 0 && action.getEffectiveWeight() < BLADE_SWINGS.weightFloor)) release();
            else {
              const head: number = headAt(path, action.time);
              if (head === 0 || !running.placed) {
                rig.root.updateWorldMatrix(true, false);
                trail.follow(rig.root.matrixWorld);
                running.placed = true;
              }
              const frames: readonly BladeFrame[] = contact.follow(trail.mesh.matrix, head);
              if (head > 0) trail.trace(frames, head);
              trail.step(dt, head);
              if (head >= 1 || !trail.live()) running = null;
              for (const other of trails) if (other !== trail) other.step(dt, 0);
              return;
            }
          }
          for (const trail of trails) trail.step(dt, 0);
        },
        release,
        clear(): void {
          started = null;
          running = null;
          forget();
          for (const trail of trails) trail.clear();
          gleam.clear();
        },
        dispose(): void {
          forget();
          for (const trail of trails) trail.dispose();
          gleam.dispose();
        },
      };
    },
  };
}
