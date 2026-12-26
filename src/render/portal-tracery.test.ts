import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color } from 'three';
import { unsafeGlsl } from '../../test/glsl-support.ts';
import { archVeilKeeper } from './place-veil.ts';
import { PORTAL_TRACERY } from './portal-tracery.ts';
import { PANE_FRAGMENT } from './portal-view.ts';

void test('a fixed arch and a travelling portal both carry the clock rose inside their fading surface', (): void => {
  const arch = archVeilKeeper(new Color(0xffffff));
  for (const shader of [arch.material.fragmentShader, PANE_FRAGMENT]) {
    const at: number = shader.indexOf('= tracery(');
    assert.ok(at > shader.indexOf('void main()') && at < shader.indexOf('gl_FragColor'));
    assert.equal(shader.split(PORTAL_TRACERY).length, 2);
    assert.doesNotMatch(shader, /\$\w+\./);
    assert.deepEqual(unsafeGlsl(shader), []);
  }
  arch.material.dispose();
  arch.geometry.dispose();
});
