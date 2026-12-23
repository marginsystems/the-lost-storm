import type { MonsterState, World } from '../../sim/world/types.ts';
import type { ActorView } from './actor-pose.ts';
import type { GhostUniforms } from './ghost-material.ts';
import { stirStorm } from './ghost-storm.ts';
import { fadeEcho } from './monster-body.ts';
import type { MonsterEntry } from './monster-roster.ts';
import type { ParticleSystem } from './particles.ts';
import { createSlainEchoes, echoGone, type SlainEchoes } from './slain-echo.ts';

export const LEAVING_ECHOES = {
  leaveTime: 1.2,
} as const;

interface LeavingEcho {
  readonly entry: MonsterEntry;
  readonly ghost: GhostUniforms;
  age: number;
}

export interface LeavingEchoes {
  add(entry: MonsterEntry, ghost: GhostUniforms): void;
  burn(world: World, monster: MonsterState, view: ActorView, ghost: GhostUniforms, dt: number): void;
  step(dt: number): void;
  retireAll(): void;
}

export function createLeavingEchoes(retire: (entry: MonsterEntry) => void, particles: Pick<ParticleSystem, 'burst'> | null = null): LeavingEchoes {
  const slain: SlainEchoes = createSlainEchoes(particles);
  const leaving: LeavingEcho[] = [];
  return {
    add(entry: MonsterEntry, ghost: GhostUniforms): void {
      leaving.push({ entry, ghost, age: ghost.dissolve.value * LEAVING_ECHOES.leaveTime });
    },
    burn(world: World, monster: MonsterState, view: ActorView, ghost: GhostUniforms, dt: number): void {
      const gone: number = echoGone(world, monster);
      if (gone > 0) fadeEcho(view, ghost, gone);
      slain.rise(monster, view.rig.root, ghost, dt);
    },
    step(dt: number): void {
      for (let index: number = leaving.length - 1; index >= 0; index -= 1) {
        const echo: LeavingEcho | undefined = leaving[index];
        if (echo === undefined) continue;
        echo.age += dt;
        stirStorm(echo.ghost.storm, dt, echo.ghost.storm.state.value.x, null);
        fadeEcho(echo.entry.view, echo.ghost, Math.min(1, echo.age / LEAVING_ECHOES.leaveTime));
        if (echo.entry.swap !== null) fadeEcho(echo.entry.swap.old, echo.ghost, Math.min(1, echo.age / LEAVING_ECHOES.leaveTime));
        if (echo.age < LEAVING_ECHOES.leaveTime) continue;
        retire(echo.entry);
        leaving.splice(index, 1);
      }
    },
    retireAll(): void {
      for (const echo of leaving.splice(0, leaving.length)) retire(echo.entry);
    },
  };
}
