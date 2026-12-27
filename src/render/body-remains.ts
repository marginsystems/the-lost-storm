import type { MonsterState, WorldEvent } from '../../sim/world/types.ts';
import type { ActorView } from './actor-pose.ts';
import { poseOf } from './actor-pose.ts';
import type { RestingBody } from './body-rest.ts';
import { bodyGone, restBody, sinkDepth, sinkProgress, stepBodies } from './body-rest.ts';

export interface BodyPlace {
  readonly turnRate: number;
  floorAt(x: number, z: number): number;
  draw(view: ActorView, x: number, floor: number, z: number): void;
  seen(view: ActorView, x: number, floor: number, z: number): boolean;
}

export interface BodyRemains<T> {
  see(monster: MonsterState): void;
  lay(owner: T, view: ActorView, id: number, plain: boolean, events: readonly WorldEvent[]): boolean;
  step(dt: number, place: BodyPlace): void;
  clear(): void;
}

interface Lying<T> {
  readonly owner: T;
  readonly view: ActorView;
  readonly monster: MonsterState;
  readonly rest: RestingBody;
  deadTime: number;
  floor: number | null;
  shadowOpacity: number;
}

export function raisedFrom(events: readonly WorldEvent[], id: number): boolean {
  return events.some((event: WorldEvent): boolean => event.type === 'revive' && event.corpseId === id);
}

export function leavesBody(monster: Pick<MonsterState, 'alive' | 'yielded'> | undefined, plain: boolean, deathClip: boolean): boolean {
  return monster !== undefined && plain && deathClip && !monster.alive && !monster.yielded;
}

export function createBodyRemains<T>(bury: (owner: T) => void): BodyRemains<T> {
  const lying: Lying<T>[] = [];
  const fallen: Map<number, MonsterState> = new Map<number, MonsterState>();
  const release = (body: Lying<T>): void => {
    body.view.setShadowOpacity(1);
    bury(body.owner);
  };
  return {
    see(monster: MonsterState): void {
      if (!monster.alive) fallen.set(monster.id, monster);
    },
    lay(owner: T, view: ActorView, id: number, plain: boolean, events: readonly WorldEvent[]): boolean {
      const monster: MonsterState | undefined = fallen.get(id);
      fallen.delete(id);
      if (monster === undefined || !leavesBody(monster, plain, view.rig.clips.death.length > 0) || raisedFrom(events, id)) return false;
      view.setHover(false);
      lying.push({ owner, view, monster, rest: restBody(id), deadTime: monster.deadTime, floor: null, shadowOpacity: 1 });
      return true;
    },
    step(dt: number, place: BodyPlace): void {
      if (lying.length === 0) return;
      stepBodies(
        lying.map((body: Lying<T>): RestingBody => body.rest),
        dt,
      );
      for (let index: number = lying.length - 1; index >= 0; index -= 1) {
        const body: Lying<T> | undefined = lying[index];
        if (body === undefined) continue;
        if (bodyGone(body.rest)) {
          release(body);
          lying.splice(index, 1);
          continue;
        }
        body.deadTime += dt;
        const at: MonsterState = body.monster;
        const floor: number = place.floorAt(at.pos.x, at.pos.z);
        place.draw(body.view, at.pos.x, floor, at.pos.z);
        const sinking: number = sinkProgress(body.rest);
        const nextOpacity: number = 1 - sinking;
        if (nextOpacity !== body.shadowOpacity) {
          body.shadowOpacity = nextOpacity;
          body.view.setShadowOpacity(nextOpacity);
        }
        if (sinking === 0 && body.floor === floor && body.view.atRest()) continue;
        body.floor = floor;
        body.view.sync(dt, { ...poseOf(at, null), deadTime: body.deadTime }, { rise: 1, floor, turnRate: place.turnRate, seen: place.seen(body.view, at.pos.x, floor, at.pos.z), sink: sinkDepth(body.rest, body.view.height) });
      }
    },
    clear(): void {
      fallen.clear();
      for (const body of lying.splice(0, lying.length)) release(body);
    },
  };
}
