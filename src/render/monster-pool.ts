import type { MonsterDef } from '../../sim/content/types.ts';
import { PACED_WORK, workPaced, type CostLimit, type FramePacer } from './paced-work.ts';
import { monsterKey, type ZoneBody } from './zone-bodies.ts';

export const MONSTER_POOL = {
  perKind: 8,
  sparesPerFrame: 1,
} as const;

export interface PooledBody {
  dispose(): void;
}

export interface MonsterPoolDeps<Body extends PooledBody> {
  readonly make: (def: MonsterDef) => Body | null;
  readonly rest: (body: Body) => void;
  readonly pacer: FramePacer;
  readonly warn: (text: string) => void;
}

export interface MonsterPool<Body extends PooledBody> {
  take(def: MonsterDef): Body | null;
  keep(def: MonsterDef, body: Body): void;
  prepare(wanted: ReadonlyMap<string, ZoneBody>): Body[];
  stock(def: MonsterDef): Body | null;
  buildSpares(): void;
  forgetSpares(): void;
}

export function createMonsterPool<Body extends PooledBody>({ make, rest, pacer, warn }: MonsterPoolDeps<Body>): MonsterPool<Body> {
  const pool: Map<string, Body[]> = new Map<string, Body[]>();
  let bodies: ReadonlyMap<string, ZoneBody> = new Map<string, ZoneBody>();
  let round: number = 0;
  let due: readonly ZoneBody[] | null = null;

  const keep = (def: MonsterDef, body: Body): void => {
    rest(body);
    const key: string = monsterKey(def);
    const kept: Body[] = pool.get(key) ?? [];
    if (kept.length >= Math.max(MONSTER_POOL.perKind, bodies.get(key)?.spares ?? 0)) {
      body.dispose();
      return;
    }
    kept.push(body);
    pool.set(key, kept);
  };

  const short = (body: ZoneBody): boolean => (pool.get(monsterKey(body.def))?.length ?? 0) < body.spares;
  const limit: CostLimit<ZoneBody> = { perFrame: MONSTER_POOL.sparesPerFrame, cost: (body: ZoneBody): number => (short(body) ? 1 : 0) };

  return {
    take(def: MonsterDef): Body | null {
      return pool.get(monsterKey(def))?.pop() ?? null;
    },
    keep,
    prepare(wanted: ReadonlyMap<string, ZoneBody>): Body[] {
      bodies = wanted;
      round += 1;
      due = [...wanted.values()];
      const unwanted: Body[] = [];
      for (const [look, views] of pool) {
        if (wanted.has(look)) continue;
        unwanted.push(...views);
        pool.delete(look);
      }
      const made: Body[] = [];
      for (const { def } of due) {
        const waiting: readonly Body[] = pool.get(monsterKey(def)) ?? [];
        const body: Body | null = waiting[0] ?? make(def);
        if (body === null) continue;
        if (!waiting.includes(body)) keep(def, body);
        made.push(body);
      }
      for (const body of unwanted) body.dispose();
      return made;
    },
    stock(def: MonsterDef): Body | null {
      const waiting: Body | undefined = pool.get(monsterKey(def))?.[0];
      if (waiting !== undefined) return waiting;
      const body: Body | null = make(def);
      if (body !== null) keep(def, body);
      return body;
    },
    buildSpares(): void {
      if (due === null) return;
      const mine: number = round;
      const jobs: ZoneBody[] = due.flatMap((body: ZoneBody): ZoneBody[] => Array.from({ length: body.spares }, (): ZoneBody => body));
      due = null;
      const work = (wanted: ZoneBody): void => {
        if (mine !== round || !short(wanted)) return;
        const body: Body | null = make(wanted.def);
        if (body !== null) keep(wanted.def, body);
      };
      pacer
        .next()
        .then((): Promise<void> => workPaced(jobs, work, pacer, PACED_WORK.frameBudgetMs, limit))
        .catch((error: unknown): void => {
          warn(`Building spare monster bodies failed: ${String(error)}`);
        });
    },
    forgetSpares(): void {
      round += 1;
      due = null;
    },
  };
}
