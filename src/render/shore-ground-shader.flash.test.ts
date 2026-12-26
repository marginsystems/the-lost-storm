import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { VoidShore } from '../../sim/content/story-types.ts';
import { threeSource } from '../../test/three-source-support.ts';
import { DIRECT_CALL, skipDarkLights } from '../three-kit/dark-lights.ts';
import { loopPointLights } from '../three-kit/point-light-loop.ts';
import { FAR_LIGHT } from './far-light.ts';
import { SHORE_GROUND_LOOK, shadedLights, shoreGroundParts } from './shore-ground-shader.ts';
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

void test('lightning far off lights the ground as a sun does: shaded by what stands there, its shine apart from the lamps', (): void => {
  const chunk: string = threeSource('renderers', 'shaders', 'ShaderChunk', 'lights_fragment_begin.glsl.js');
  for (const lights of [chunk, loopPointLights(skipDarkLights(chunk))].map((source: string): string => shadedLights(source))) {
    const lamps: string = lights.slice(lights.indexOf('PointLight pointLight;'), lights.indexOf('SpotLight spotLight;'));
    const reads: string[] = lamps.split('getPointLightInfo( pointLight, geometryPosition, directLight );').slice(1);
    assert.ok(reads.length > 0);
    for (const after of reads) {
      const far: number = after.indexOf(`if ( ${FAR_LIGHT.far} ) {`);
      const shaded: number = after.indexOf('directLight.color *= shoreCast;');
      const lit: number = after.indexOf(DIRECT_CALL);
      const apart: number = after.indexOf('shoreFar += reflectedLight.directSpecular - shoreShine;');
      assert.ok(far >= 0 && far < shaded && shaded < lit && lit < apart);
    }
    assert.ok(lights.indexOf('+ shoreFar;') > lights.indexOf('SpotLight spotLight;'));
    assert.equal(lights.split('float shoreBlaze = 0.0;').length, 2);
  }
  assert.throws((): string => shadedLights('void main() {}'), /no point lights/);
});
