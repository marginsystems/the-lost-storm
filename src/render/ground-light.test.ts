import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color } from 'three';
import { GROUND_DECAL_FRAGMENT, GROUND_DECAL_VERTEX } from './ground-decal.ts';
import { GROUND_LIGHT, GROUND_LIGHT_FRAGMENT, GROUND_LIGHT_VERTEX, groundLightMaterial } from './ground-light.ts';

const boxOf = (shader: string): string => /float litReach\(\) \{[\s\S]*?vec4 decalBox\(\) \{[\s\S]*?\n\}/.exec(shader)?.[0] ?? '';

void test('the box that is drawn and the pixels that are kept come from the same live values', (): void => {
  const box: string = boxOf(GROUND_LIGHT_VERTEX);
  assert.notEqual(box, '');
  assert.equal(boxOf(GROUND_LIGHT_FRAGMENT), box);
  for (const name of ['uRadius', 'uFront', 'uWidth', 'uWobble', 'uFill', 'uBand', 'uLane', 'uLaneSpan', 'uLaneStart', 'uExtent']) assert.ok(box.includes(name), name);
});

void test('a light with no strength covers no pixels, and none reaches past its old box', (): void => {
  const box: string = boxOf(GROUND_LIGHT_VERTEX);
  assert.ok(box.includes('if (uStrength <= 0.0) return vec4(0.0);'));
  assert.ok(box.includes('min(litReach(), uExtent)'));
  assert.ok(box.includes('max(uLaneStart - w - sway, -uExtent)'));
});

void test('the trimmed box leaves room for the widest sway the outline and its meander can reach', (): void => {
  const sway: number = Number(/uWobble \* ([\d.]+) \+/.exec(GROUND_LIGHT_VERTEX)?.[1]);
  assert.ok(sway >= (0.5 + 0.5 * GROUND_LIGHT.meanderShare) * GROUND_LIGHT.wobbleBoost - 1e-4);
});

void test('the box ends where the fill ends, with one edge width for both', (): void => {
  const edge: string = GROUND_LIGHT.fillEdge.toFixed(4);
  assert.ok(boxOf(GROUND_LIGHT_VERTEX).includes(`w * mix(${edge}, 1.0, uLane)`));
  assert.ok(GROUND_LIGHT_FRAGMENT.includes(`soft(reach, w * ${edge}, at)`));
  assert.ok(GROUND_LIGHT_FRAGMENT.includes(`soft(uLaneStart + uLaneSpan * uFront, w * ${edge}, along)`));
});

void test('hour marks stand at the full radius while the front counts the time', (): void => {
  assert.match(boxOf(GROUND_LIGHT_VERTEX), /#ifdef HOUR_MARKS\n {2}reach = max\(reach, uRadius\);\n#endif/);
});

void test('every value the box reads is one the material holds', (): void => {
  const material = groundLightMaterial(new Color('#ffffff'), { kind: 'round', radius: 2, inner: 0, arc: Math.PI * 2 }, { fill: 1, band: 0, width: 0.4, wobble: 0.2 }, 'light');
  for (const [, name] of boxOf(GROUND_LIGHT_VERTEX).matchAll(/\b(u[A-Z]\w+)/g)) assert.ok(name !== undefined && name in material.uniforms, name);
  material.dispose();
});

void test('decals with no shape of their own keep their whole box', (): void => {
  for (const shader of [GROUND_DECAL_VERTEX, GROUND_DECAL_FRAGMENT.join('\n')]) assert.ok(shader.includes('vec4 decalBox() { return vec4(-uDecalHalf, -uDecalHalf, uDecalHalf, uDecalHalf); }'));
});
