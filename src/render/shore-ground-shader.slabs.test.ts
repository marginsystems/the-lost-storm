import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SHORE_GROUND_LOOK, shoreGroundParts } from './shore-ground-shader.ts';

const BRANCH: string = `if ( shelfShare > ${SHORE_GROUND_LOOK.over.seen} ) {`;

void test('the stone shelf is read only where it shows, with its own gradients, so bare sand does not pay for it', (): void => {
  const { surface } = shoreGroundParts();
  const at: number = surface.indexOf(BRANCH);
  assert.ok(at > 0);
  assert.ok(surface.indexOf('SHORE_READ( uShelfColor') > at);
  assert.ok(surface.indexOf('SHORE_READ( uShelfNormal') > at);
  assert.doesNotMatch(surface, /texture2D\( uShelf/);
  assert.ok(surface.indexOf('dFdx( shoreAt )') < at && surface.indexOf('dFdx( shoreAt )') > 0);
});

void test('a plate of the shelf is smaller than the picture on it, so no groove runs on into its own copy', (): void => {
  const plate: number = 1 / SHORE_GROUND_LOOK.slab.scale;
  const picture: number = 4.6;
  assert.ok(plate < picture * 0.7, `${plate} m`);
});

void test('stone that is not there leaves nothing behind when its branch is skipped', (): void => {
  const { spread, height, soft, seen }: Readonly<Record<'spread' | 'height' | 'soft' | 'seen', number>> = SHORE_GROUND_LOOK.over;
  const highest: number = seen * spread + (spread - 1) * -0.5 + 0.5 * height;
  assert.ok(highest < 0.5 - soft);
  assert.ok(seen > 0.2);
});
