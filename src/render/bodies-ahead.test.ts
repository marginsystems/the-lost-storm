import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Object3D } from 'three';
import { Group } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, MonsterDef, NpcDef, ZoneDef } from '../../sim/content/types.ts';
import type { World } from '../../sim/world/types.ts';
import { worldIn, zoneOf } from '../../test/support.ts';
import type { AheadBodies } from './bodies-ahead.ts';
import { raiseBodiesAhead } from './bodies-ahead.ts';
import type { FramePacer } from './paced-work.ts';
import { zoneBodies } from './zone-bodies.ts';

const CONTENT: Content = loadContent();
const HALL: ZoneDef = zoneOf(CONTENT, 'hall_of_time');

interface Bench {
  readonly world: World;
  readonly asked: string[];
  readonly bodies: AheadBodies;
}

function bench(missing: string | null = null): Bench {
  const asked: string[] = [];
  const bodyOf = (id: string): Object3D | null => {
    asked.push(id);
    return id === missing ? null : new Group();
  };
  return {
    world: worldIn(CONTENT, 'between', 1),
    asked,
    bodies: {
      npcs: { expectOne: (def: NpcDef): Object3D | null => bodyOf(def.id) },
      roster: {
        stock: (def: MonsterDef): Object3D | null => bodyOf(def.id),
        echoesAhead: (): Promise<Object3D[]> => {
          asked.push('echoes');
          return Promise.resolve([new Group()]);
        },
      },
    },
  };
}

function pacerThat(turn: () => void): FramePacer {
  return {
    now: (): number => 0,
    next: (): Promise<void> => {
      turn();
      return Promise.resolve();
    },
  };
}

void test('one body of each kind, everyone the hero will meet and the figures of its memories are made for the area to come', async (): Promise<void> => {
  const { world, asked, bodies }: Bench = bench();
  let frames: number = 0;
  const kinds: number = zoneBodies(CONTENT, HALL).size;
  const raised: readonly Object3D[] = await raiseBodiesAhead(world, HALL, bodies, pacerThat((): void => void (frames += 1)));
  assert.equal(raised.length, kinds + 2);
  assert.deepEqual(asked.slice(kinds), ['warden_guide', 'echoes']);
  assert.equal(frames, kinds);
});

void test('a body whose model is not there yet is left out', async (): Promise<void> => {
  const { world, bodies }: Bench = bench('warden_guide');
  const raised: readonly Object3D[] = await raiseBodiesAhead(world, HALL, bodies, pacerThat((): void => undefined));
  assert.equal(raised.length, zoneBodies(CONTENT, HALL).size + 1);
});

void test('no more bodies are made once the hero has left', async (): Promise<void> => {
  const { world, asked, bodies }: Bench = bench();
  await raiseBodiesAhead(world, HALL, bodies, pacerThat((): void => void (world.zone = HALL)));
  assert.equal(asked.length, 1);
});
