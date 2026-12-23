import assert from 'node:assert/strict';
import { test } from 'node:test';
import { OutputShader } from 'three/addons/shaders/OutputShader.js';
import { hazeFragment } from './haze.ts';

void test('the haze is read where the eye enters its deepest part, so ground sunk under it leaves no outline', (): void => {
  const fragment: string = hazeFragment(OutputShader.fragmentShader);
  const bed: number = fragment.indexOf('if ( world.y < bed && eye.y > bed ) world.xyz = mix( eye.xyz, world.xyz, ( eye.y - bed ) / ( eye.y - world.y ) );');
  assert.ok(bed > fragment.indexOf('float rise = clamp( ( hazeShape.x - world.y ) / hazeShape.y, 0.0, 1.0 );'));
  for (const reader of ['hazeClear.xy', 'hazeNoise']) assert.ok(fragment.lastIndexOf(reader) > bed, reader);
});
