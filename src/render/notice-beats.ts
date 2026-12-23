import type { MonsterState, World, WorldEvent } from '../../sim/world/types.ts';
import { distance } from '../../sim/math.ts';
import type { Blow } from './body-recoil.ts';
import type { Later } from './hit-hold.ts';
import { createLater } from './hit-hold.ts';
import { leaveShake } from './notice-shake.ts';

export const NOTICE = {
  apart: 0.075,
  uneven: 0.6,
  spread: 0.618034,
  longest: 0.42,
  rear: 1,
  heavy: 0.6,
  heavyScale: 1.35,
  settled: 4,
} as const;

export interface NoticeBeat {
  readonly monster: MonsterState;
  readonly from: Blow;
}

export interface NoticeBeats {
  handle(events: readonly WorldEvent[], world: World): void;
  step(dt: number, world: World): NoticeBeat[];
  clear(): void;
}

export function noticeDelay(place: number, id: number): number {
  const uneven: number = place === 0 ? 0 : ((id * NOTICE.spread) % 1) * NOTICE.apart * NOTICE.uneven;
  return Math.min(NOTICE.longest, place * NOTICE.apart + uneven);
}

export function rearedFrom(monster: Pick<MonsterState, 'pos' | 'facing' | 'def'>, seen: { readonly x: number; readonly z: number }): Blow {
  const away: { readonly x: number; readonly z: number } = { x: monster.pos.x - seen.x, z: monster.pos.z - seen.z };
  const length: number = Math.hypot(away.x, away.z);
  const strength: number = NOTICE.rear * (monster.def.scale >= NOTICE.heavyScale ? NOTICE.heavy : 1);
  if (length <= 0) return { x: -Math.sin(monster.facing), z: -Math.cos(monster.facing), strength };
  return { x: away.x / length, z: away.z / length, strength };
}

export function createNoticeBeats(): NoticeBeats {
  const waiting: Later<MonsterState> = createLater<MonsterState>();
  const noticed: WeakMap<MonsterState, number> = new WeakMap<MonsterState, number>();
  return {
    handle(events: readonly WorldEvent[], world: World): void {
      const roused: Set<number> = new Set<number>();
      for (const event of events) if (event.type === 'aggro') roused.add(event.monsterId);
      if (roused.size === 0) return;
      for (const event of events) if (event.type === 'damage') roused.delete(event.targetId);
      const hero: World['player']['pos'] = world.player.pos;
      const pack: MonsterState[] = world.monsters.filter((monster: MonsterState): boolean => roused.has(monster.id) && monster.alive && monster.spawnTime <= 0 && monster.def.boss === null && world.time - (noticed.get(monster) ?? -Infinity) >= NOTICE.settled);
      pack.sort((a: MonsterState, b: MonsterState): number => distance(a.pos, hero) - distance(b.pos, hero));
      for (const [place, monster] of pack.entries()) {
        noticed.set(monster, world.time);
        waiting.add(noticeDelay(place, monster.id), monster);
      }
    },
    step(dt: number, world: World): NoticeBeat[] {
      const beats: NoticeBeat[] = waiting.take(dt).filter((monster: MonsterState): boolean => monster.alive && monster.aggro).map((monster: MonsterState): NoticeBeat => ({ monster, from: rearedFrom(monster, world.player.pos) }));
      for (const beat of beats) leaveShake(beat);
      return beats;
    },
    clear: (): void => waiting.clear(),
  };
}
