import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SHORE_GROUND_LOOK, shoreGroundParts } from './shore-ground-shader.ts';

type Still = Readonly<Record<'scale' | 'share' | 'shallow', number>>;
type Pool = Readonly<Record<'shallow' | 'dark' | 'depth' | 'edge', number>>;

const LARGEST_POOL_METRES: number = 7;

void test('a pool is wide enough to hold more than one cloud, so it never reads as one flat colour', (): void => {
  const { scale, share }: Still = SHORE_GROUND_LOOK.still;
  const repeat: number = 1 / (SHORE_GROUND_LOOK.sky.scale * scale);
  assert.ok(repeat < LARGEST_POOL_METRES, `${repeat} m`);
  assert.ok(share > 0.5 && share < 0.8);
});

void test('the bed shows at the rim of a pool and fades into the reflection where it is deep', (): void => {
  const { shallow, dark, depth, edge }: Pool = SHORE_GROUND_LOOK.pool;
  const still: Still = SHORE_GROUND_LOOK.still;
  assert.ok(shallow > dark * 2);
  assert.ok(depth > edge);
  assert.ok(still.shallow < 0.6);
});

void test('the clouds in still water are read only inside a pool, and before the rocks are laid over them', (): void => {
  const { glow } = shoreGroundParts();
  const branch: number = glow.indexOf('if ( stillPool >');
  const clouds: number = glow.indexOf('stillCloud');
  assert.ok(branch > 0 && clouds > branch);
  assert.ok(glow.indexOf('mirrorStone') > clouds);
});

void test('the open sea keeps its own broad light: no cloud or rock of the pools is laid over moving water', (): void => {
  const { glow } = shoreGroundParts();
  assert.ok(glow.includes('float stillPool = pool * ( 1.0 - sea );'));
  const inside: string = glow.slice(glow.indexOf('if ( stillPool >'), glow.lastIndexOf('}'));
  assert.ok(!/[ (]pool[ )]/.test(inside), inside);
  assert.match(inside, /mirrorStone, .*\* \( 1\.0 - sea \) \)/);
});
