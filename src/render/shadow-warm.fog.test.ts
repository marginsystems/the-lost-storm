import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Fog, Scene } from 'three';
import { missingLines, threeSource } from '../../test/three-source-support.ts';
import { withoutFog } from './shadow-warm.ts';

void test('shadow stand-ins are compiled without the scene\'s fog, as the shadow pass draws them, and the fog is back afterwards even when the compile throws', (): void => {
  const scene: Scene = new Scene();
  const fog: Fog = new Fog(0x000000, 1, 10);
  scene.fog = fog;
  assert.equal(withoutFog(scene, (): Fog | null => (scene.fog instanceof Fog ? scene.fog : null)), null);
  assert.equal(scene.fog, fog);
  assert.throws((): void => withoutFog(scene, (): void => {
    throw new Error('compile failed');
  }));
  assert.equal(scene.fog, fog);
});

void test('three still draws shadow casters with no scene and keys a program by whether the scene has exponential fog', (): void => {
  assert.deepEqual(missingLines(threeSource('renderers', 'webgl', 'WebGLShadowMap.js'), ['renderer.renderBufferDirect( shadowCamera, null, geometry, depthMaterial, object, null );']), []);
  assert.deepEqual(missingLines(threeSource('renderers', 'WebGLRenderer.js'), ['if ( scene === null ) scene = _emptyScene;']), []);
  assert.deepEqual(missingLines(threeSource('renderers', 'webgl', 'WebGLPrograms.js'), ['fogExp2: ( !! fog && fog.isFogExp2 ),', 'array.push( parameters.fogExp2 );']), []);
});
