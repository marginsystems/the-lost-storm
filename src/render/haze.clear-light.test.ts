import assert from 'node:assert/strict';
import { test } from 'node:test';
import { OutputShader } from 'three/addons/shaders/OutputShader.js';
import { hazeFragment } from './haze.ts';

void test('empty air skips noise while a lamp still lights the clearing around the hero', (): void => {
  const fragment: string = hazeFragment(OutputShader.fragmentShader);
  const skip: number = fragment.indexOf('if (depth - along <=');
  assert.ok(skip > 0 && skip < fragment.indexOf('vec3 offset = delta - along * ray;'));
  assert.ok(skip < fragment.indexOf('float glow = exp2('));
  const clear: number = fragment.indexOf('float clear = smoothstep(');
  const noise: number = fragment.indexOf('hazeNoise(', fragment.indexOf('vec3 hazeLayer('));
  assert.ok(clear > 0 && noise > clear);
  const beforeNoise: string = fragment.slice(clear, noise);
  assert.ok(beforeNoise.includes('vec3 energy = lampEnergy( eye, surface );'));
  assert.deepEqual(beforeNoise.match(/if .*return colour;/g), [
    'if ( min( rise, min( clear, shown ) ) == 0.0 && energy == vec3( 0.0 ) ) return colour;',
  ]);
  assert.ok(fragment.includes('vec3 scattered = lampScatter( energy, wisps ) * hazeShape.z;'));
  assert.ok(fragment.includes('return mix( colour, hazeColour + hazeDrift.z * colour, amount ) + scattered;'));
});
