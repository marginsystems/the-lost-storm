import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { VoidShore } from '../../sim/content/story-types.ts';
import { SHORE_GROUND_LOOK, shoreGroundParts } from './shore-ground-shader.ts';
import { VOID_VIEW } from './void-view.ts';

type Shine = Readonly<Record<'glint' | 'calm', number>>;

function luma(colour: string | number, strength: number): number {
  const { r, g, b }: Color = new Color(colour);
  return (r * 0.3 + g * 0.59 + b * 0.11) * strength;
}

function glare(blaze: number): number {
  const { glint, calm }: Shine = SHORE_GROUND_LOOK.shore;
  return glint * Math.min(1, calm / blaze);
}

void test('lightning lights the sea without burning it white, and leaves the calm shine alone', (): void => {
  const shore: VoidShore | null | undefined = loadContent().zones.get('between')?.void?.shore;
  if (shore === null || shore === undefined) throw new Error('no shore');
  const calm: number = luma(shore.ambience.keyColor, shore.ambience.keyIntensity);
  const { glint }: Shine = SHORE_GROUND_LOOK.shore;
  assert.equal(glare(calm), glint);
  assert.ok(glare(calm + luma(VOID_VIEW.flashColor, VOID_VIEW.landFlash.intensity)) < glint * 0.5);
});

void test('the storm light is added up before the shine is limited by it', (): void => {
  const { lights, ambient } = shoreGroundParts();
  const start: number = lights.indexOf('float shoreBlaze = 0.0;');
  assert.ok(start > 0);
  assert.ok(lights.indexOf('shoreBlaze += shoreLuma( directLight.color );') > start);
  assert.match(ambient, /float shoreSpark = [^;]*shoreBlaze/);
  assert.match(ambient, /directSpecular \*= shoreSpark \/ \( shoreSpark \+ shoreLuma\( reflectedLight\.directSpecular \) \);/);
});
