import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, PropDef } from '../../sim/content/types.ts';
import { footShare, ROCK_SURFACE, ROCK_WEATHER } from './rock-weather.ts';
import { shoreGroundParts } from './shore-ground-shader.ts';

type Foot = Readonly<Record<'high' | 'soft', number>>;

void test('the soaked foot of a rock follows its height, so a small stone keeps a dry top', (): void => {
  const content: Content = loadContent();
  const { high, soft }: Foot = ROCK_WEATHER.foot;
  for (const id of ['shore_shard', 'shore_path_stone', 'shore_rock_flat', 'shore_boulder', 'shore_crag_split']) {
    const def: PropDef | undefined = content.props.get(id);
    if (def === undefined) throw new Error(`no ${id}`);
    assert.ok((high + soft) * footShare(def.height) < def.height * 0.6, id);
  }
  assert.equal(footShare(6), 1);
  assert.match(ROCK_SURFACE, /propAbove \/ uRockFoot/);
});

void test('pebbles gather at the foot of whatever stands on the shore, and never on the road', (): void => {
  const { surface } = shoreGroundParts();
  const heaped: number = surface.indexOf('pebbleShare = max( pebbleShare');
  assert.ok(heaped > surface.indexOf('float shoreTouch'));
  assert.ok(heaped < surface.indexOf('pebbleShare *= 1.0 -'));
});
