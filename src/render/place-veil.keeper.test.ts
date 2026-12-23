import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Mesh } from 'three';
import { Box3, Color, ShaderMaterial, Vector3 } from 'three';
import { must } from '../../test/support.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { MarkerKind } from '../../sim/content/marker-types.ts';
import { disposeObject, programKeepers } from './effect-shapes.ts';
import { createPlaceVeil } from './place-veil.ts';

function programFields(material: ShaderMaterial): Record<string, unknown> {
  return {
    type: material.type,
    vertexShader: material.vertexShader,
    fragmentShader: material.fragmentShader,
    transparent: material.transparent,
    blending: material.blending,
    side: material.side,
    depthWrite: material.depthWrite,
    depthTest: material.depthTest,
    forceSinglePass: material.forceSinglePass,
    uniforms: Object.keys(material.uniforms).toSorted(),
  };
}

void test('the effects keep the shader of the way home a boss leaves, so the kill never waits for it to compile', (): void => {
  const { markers } = loadContent();
  const home: MarkerKind = must(markers.kinds.get(markers.roles.home), 'way home kind');
  const live = createPlaceVeil(must(home.veil, 'way home veil'), new Box3(new Vector3(-1, 0, 0), new Vector3(1, 2.8, 0)), new Color(0x888888));
  const keepers: Mesh[] = programKeepers(new Color(0xffffff));
  const keeper: Mesh = must(keepers.find((kept: Mesh): boolean => kept.material instanceof ShaderMaterial && kept.material.fragmentShader === live.material.fragmentShader), 'way home keeper');
  assert.ok(keeper.material instanceof ShaderMaterial);
  assert.deepEqual(programFields(keeper.material), programFields(live.material));
  assert.equal(keeper.material.uniforms['uStrength']?.value, 0);
  assert.notEqual(keeper.geometry.getAttribute('normal'), undefined);
  for (const kept of keepers) disposeObject(kept);
  live.material.dispose();
});
