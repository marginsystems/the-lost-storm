import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, MonsterDef } from '../../sim/content/types.ts';
import { createMonsterPool, MONSTER_POOL } from './monster-pool.ts';
import type { MonsterPool } from './monster-pool.ts';
import { monsterKey } from './zone-bodies.ts';
import type { ZoneBody } from './zone-bodies.ts';

const content: Content = loadContent();
const [FIRST, SECOND]: readonly MonsterDef[] = [...content.monsters.values()];
const SETTLE_TURNS = 40;

interface Body {
  readonly def: MonsterDef;
  rested: number;
  disposed: boolean;
  dispose(): void;
}

interface Bench {
  readonly pool: MonsterPool<Body>;
  readonly made: Body[];
  readonly warnings: string[];
  frames: number;
}

function kinds(): readonly [MonsterDef, MonsterDef] {
  assert.ok(FIRST !== undefined && SECOND !== undefined);
  return [FIRST, SECOND];
}

function body(def: MonsterDef): Body {
  return {
    def,
    rested: 0,
    disposed: false,
    dispose(): void {
      this.disposed = true;
    },
  };
}

function bench(): Bench {
  const made: Body[] = [];
  const warnings: string[] = [];
  const state: Bench = {
    made,
    warnings,
    frames: 0,
    pool: createMonsterPool<Body>({
      make(def: MonsterDef): Body {
        const next: Body = body(def);
        made.push(next);
        return next;
      },
      rest(kept: Body): void {
        kept.rested += 1;
      },
      pacer: {
        now: (): number => 0,
        next(): Promise<void> {
          state.frames += 1;
          return Promise.resolve();
        },
      },
      warn: (text: string): void => void warnings.push(text),
    }),
  };
  return state;
}

function wanted(...bodies: readonly ZoneBody[]): ReadonlyMap<string, ZoneBody> {
  return new Map<string, ZoneBody>(bodies.map((entry: ZoneBody): [string, ZoneBody] => [monsterKey(entry.def), entry]));
}

async function settle(turns: number = SETTLE_TURNS): Promise<void> {
  if (turns === 0) return;
  await Promise.resolve();
  await settle(turns - 1);
}

void test('a kept body is rested and handed out again', (): void => {
  const { pool, made } = bench();
  const [def, other] = kinds();
  const kept: Body = body(def);
  assert.equal(pool.take(def), null);
  pool.keep(def, kept);
  assert.equal(kept.rested, 1);
  assert.equal(pool.take(other), null);
  assert.equal(pool.take(def), kept);
  assert.equal(pool.take(def), null);
  assert.equal(made.length, 0);
});

void test('a body past the limit is disposed', (): void => {
  const { pool } = bench();
  const [def] = kinds();
  const bodies: readonly Body[] = Array.from({ length: MONSTER_POOL.perKind + 1 }, (): Body => body(def));
  for (const kept of bodies) pool.keep(def, kept);
  assert.deepEqual(bodies.map((kept: Body): boolean => kept.disposed), [...Array.from({ length: MONSTER_POOL.perKind }, (): boolean => false), true]);
});

void test('a zone gets one body of each kind, and kinds it does not want are disposed', (): void => {
  const { pool, made } = bench();
  const [def, other] = kinds();
  const stale: Body = body(other);
  pool.keep(other, stale);
  const ready: Body[] = pool.prepare(wanted({ def, spares: 2 }));
  assert.deepEqual(ready, made);
  assert.equal(made.length, 1);
  assert.equal(stale.disposed, true);
  assert.deepEqual(pool.prepare(wanted({ def, spares: 2 })), ready);
  assert.equal(made.length, 1);
});

void test('a kind stocked ahead is made once and is the body the zone then uses', (): void => {
  const { pool, made }: Bench = bench();
  const [first]: readonly [MonsterDef, MonsterDef] = kinds();
  const stocked: Body | null = pool.stock(first);
  assert.equal(pool.stock(first), stocked);
  assert.deepEqual(pool.prepare(new Map([[monsterKey(first), { def: first, spares: 1 }]])), [stocked]);
  assert.equal(made.length, 1);
});

void test('the spares of a zone are built one a frame, up to the number it asks for', async (): Promise<void> => {
  const state: Bench = bench();
  const [def] = kinds();
  state.pool.prepare(wanted({ def, spares: 3 }));
  state.pool.buildSpares();
  assert.equal(state.made.length, 1);
  await settle();
  assert.equal(state.made.length, 3);
  assert.equal(state.frames, 2);
  state.pool.buildSpares();
  await settle();
  assert.equal(state.made.length, 3);
  assert.deepEqual(state.warnings, []);
});

void test('spares that belong to an earlier zone are not built', async (): Promise<void> => {
  const { pool, made } = bench();
  const [def] = kinds();
  pool.prepare(wanted({ def, spares: 3 }));
  pool.buildSpares();
  pool.forgetSpares();
  await settle();
  assert.equal(made.length, 1);
  pool.prepare(wanted({ def, spares: 3 }));
  pool.forgetSpares();
  pool.buildSpares();
  await settle();
  assert.equal(made.length, 1);
});
