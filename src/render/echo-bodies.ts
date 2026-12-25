import type { Object3D } from 'three';
import type { MomentDef, MomentEcho } from '../../sim/content/moment-types.ts';
import type { MonsterDef, ZoneDef } from '../../sim/content/types.ts';
import { allHold } from '../../sim/world/conditions.ts';
import { momentOfEcho } from '../../sim/world/moments.ts';
import type { MomentFigure, MomentState, MonsterState, World } from '../../sim/world/types.ts';
import type { ActorView } from './actor-view.ts';
import { ghostLook, type EchoLook, type MonsterBodyMaker } from './monster-body.ts';
import { workPaced, type FramePacer } from './paced-work.ts';

interface PreparedEcho {
  readonly view: ActorView;
  readonly echo: EchoLook;
}

export interface EchoBodies {
  prepare(world: World, pacer: FramePacer, next?: ZoneDef | null): Promise<Object3D[]>;
  take(world: World, monster: MonsterState): PreparedEcho | null;
  clear(): void;
}

export function createEchoBodies(make: MonsterBodyMaker): EchoBodies {
  const kept: Map<MomentEcho, PreparedEcho> = new Map();
  let generation: number = 0;
  const clear = (): void => {
    generation += 1;
    for (const body of kept.values()) body.view.dispose();
    kept.clear();
  };
  return {
    clear,
    async prepare(world: World, pacer: FramePacer, next: ZoneDef | null = null): Promise<Object3D[]> {
      clear();
      const field = (next ?? world.zone).moments;
      if (field === null || !field.combat || field.sure.length === 0 || (next === null && !allHold(world, field.sure))) return [];
      const round: number = generation;
      const jobs: (() => void)[] = [];
      for (const choice of field.first) {
        const def: MomentDef | undefined = world.content.moments.defs.get(choice.moment);
        if (def === undefined) continue;
        for (const entry of def.echoes) {
          const base: MonsterDef | undefined = world.content.monsters.get(entry.monster);
          if (!entry.turns || base === undefined) continue;
          jobs.push((): void => {
            if (kept.has(entry)) return;
            const echo: EchoLook = ghostLook(world, def.tint);
            const view: ActorView | null = make({ def: entry.look === null ? base : { ...base, ...entry.look }, facing: 0, echo });
            if (view !== null) kept.set(entry, { view, echo });
          });
        }
      }
      await workPaced(jobs, (job: () => void): void => job(), pacer, 0, null, (): boolean => generation === round);
      return generation === round ? [...kept.values()].map((body: PreparedEcho): Object3D => body.view.rig.root) : [];
    },
    take(world: World, monster: MonsterState): PreparedEcho | null {
      if (kept.size === 0) return null;
      const moment: MomentState | null = momentOfEcho(world, monster.id);
      const figure = moment?.figures.find((candidate: MomentFigure): boolean => candidate.monsterId === monster.id);
      if (moment === null || figure === undefined) return null;
      const entry: MomentEcho | undefined = moment.def.echoes[figure.echo];
      if (entry === undefined) return null;
      const body: PreparedEcho | undefined = kept.get(entry);
      if (body === undefined) return null;
      kept.delete(entry);
      body.view.face(monster.facing);
      return body;
    },
  };
}
