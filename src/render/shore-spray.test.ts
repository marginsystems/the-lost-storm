import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DataTexture } from 'three';
import { must } from '../../test/support.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { VoidShore } from '../../sim/content/story-types.ts';
import type { Content } from '../../sim/content/types.ts';
import { SHORE_NOISE, shoreNoisePixels } from './shore-ground.ts';
import { SHORE_SEA_LOOK } from './shore-sea-shader.ts';
import type { SprayRock } from './shore-spray.ts';
import { SHORE_SPRAY, sprayGeometry, sprayShaders, surfRocks, swellTurn } from './shore-spray.ts';

const content: Content = loadContent();
const shore: VoidShore = must(content.zones.get('between')?.void?.shore, 'shore');
const noise: DataTexture = new DataTexture(shoreNoisePixels(), SHORE_NOISE.size, SHORE_NOISE.size);
const TURN: number = Math.PI * 2;

void test('spray is thrown only by the rocks that stand in the surf', (): void => {
  const rocks: readonly SprayRock[] = surfRocks(shore.props, content.props, noise);
  assert.ok(rocks.length >= 6 && rocks.length < shore.props.length / 4, `${rocks.length} rocks`);
  for (const rock of rocks) assert.ok(rock.z >= SHORE_SPRAY.surf.from && rock.z <= SHORE_SPRAY.surf.to && rock.reach > 0.2);
});

void test('a rock in still noise throws its spray when the crest of the swell reaches it, and a rock farther out throws first', (): void => {
  const still: DataTexture = new DataTexture(new Uint8Array(SHORE_NOISE.size * SHORE_NOISE.size * 4), SHORE_NOISE.size, SHORE_NOISE.size);
  const { length, rate } = SHORE_SEA_LOOK.swell;
  for (const z of [-9, -4, -0.5]) {
    const turn: number = swellTurn(still, { x: 3, z });
    const bursts: number = (Math.ceil(turn) - turn) * (TURN / rate);
    assert.ok(Math.abs(Math.sin(z * length - bursts * rate) - 1) < 1e-6, `no crest at ${z} after ${bursts} s`);
  }
});

void test('every number of the spray reaches its shader', (): void => {
  const { vertex, fragment } = sprayShaders();
  for (const text of [vertex, fragment]) assert.doesNotMatch(text, /\$|undefined|NaN/);
});

void test('spray is gone where it meets the water, so the sea never cuts a puff in a straight line', (): void => {
  const { vertex, fragment } = sprayShaders();
  assert.match(vertex, /vLift = max\( up, 0\.0 \) \+ dot\( viewMatrix\[ 1 \]\.xy, corner \* size \);/);
  assert.match(fragment, /float clear = smoothstep\( 0\.0, mix\( [\d.]+, [\d.]+, vMist \), vLift \);/);
  assert.match(fragment, /body \* mix\( 1\.0, torn, vMist \) \* clear \* vShown/);
});

void test('a phone throws fewer drops', (): void => {
  const rocks: readonly SprayRock[] = surfRocks(shore.props, content.props, noise);
  const [desktop, phone] = [SHORE_SPRAY.drops, SHORE_SPRAY.phoneDrops].map((drops: number): number => sprayGeometry(rocks, drops).instanceCount);
  assert.equal(phone, rocks.length * SHORE_SPRAY.phoneDrops);
  assert.ok(must(phone, 'phone') < must(desktop, 'desktop'));
});
