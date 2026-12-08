import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector2 } from 'three';
import { createOpeningEdgeAntialias } from './opening-edge-aa.ts';
import { ditheredOutputPass } from './output-dither.ts';

void test('the opening filter reuses the output pass and runs before display conversion', (): void => {
  const original = ditheredOutputPass();
  const output = createOpeningEdgeAntialias().output(original);
  assert.equal(output, original);
  const shader: string = output.material.fragmentShader;
  const filter: number = shader.indexOf('= wakeEdgeFilter( vUv, gl_FragColor.rgb )');
  assert.ok(filter >= 0 && filter < shader.indexOf('= sRGBTransferOETF('));
  assert.match(shader, /if \( wakeEdgeStrength <= 0\.0 \) return center;/);
  assert.match(shader, /mix\( center, clamp\( filtered, lo, hi \), weight \)/);
  output.dispose();
});

void test('an opening mix follows the shared envelope and uses the real render-target texel size after a rebuild', (): void => {
  const edge = createOpeningEdgeAntialias();
  const first = edge.output(ditheredOutputPass());
  const strength = first.uniforms['wakeEdgeStrength'];
  assert.ok(strength !== undefined);
  assert.equal(strength.value, 0);
  edge.show(1.2);
  assert.equal(strength.value, 1);
  const rebuilt = edge.output(ditheredOutputPass());
  assert.equal(rebuilt.uniforms['wakeEdgeStrength'], strength);
  rebuilt.setSize(864, 486);
  assert.deepEqual(rebuilt.uniforms['wakeEdgeTexel']?.value, new Vector2(1 / 864, 1 / 486));
  edge.show(0);
  assert.equal(strength.value, 0);
  first.dispose();
  rebuilt.dispose();
});
