import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { IUniform } from 'three';
import { ShaderLib } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, PropDef, PropLight, ZoneDef } from '../../sim/content/types.ts';
import { unsafeGlsl } from '../../test/glsl-support.ts';
import { FAR_LIGHT, nearLampsOnly } from './far-light.ts';
import { faceLitLights } from './face-light.ts';
import { calmGlints } from './hero-glint.ts';
import { softNearFires } from './near-fire.ts';
import type { ShaderSource } from './prop-surface.ts';
import { patchPropShader } from './prop-surface.ts';
import { propDressing } from './surfaces.ts';
import { patchGroundShader } from './wet-ground.ts';

const content: Content = loadContent();

function physical(): ShaderSource {
  const uniforms: Record<string, IUniform> = {};
  return { vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader, uniforms };
}

function asksForFar(text: string): boolean {
  return text.includes(FAR_LIGHT.near) || text.includes(FAR_LIGHT.far);
}

function propText(zone: ZoneDef): string {
  const shader: ShaderSource = physical();
  const { wet, ground, lift } = propDressing(zone);
  patchPropShader(shader, { tileMetres: 2, wet, ground, lift: lift === true });
  return shader.fragmentShader;
}

void test('a lamp is held down and calmed without asking whether it is far, by the same sums', (): void => {
  const asked: string = softNearFires(calmGlints(faceLitLights(undefined, false)));
  const near: string = nearLampsOnly(asked);
  assert.ok(asksForFar(asked) && !asksForFar(near));
  assert.equal(near, asked.replaceAll(`if ( ${FAR_LIGHT.near} ) `, ''));
  assert.match(near, /\n\t\tdirectLight\.color \/= sqrt\(/);
  assert.match(near, /\n\t\tglintNow \/= sqrt\(/);
  assert.deepEqual(unsafeGlsl(near), []);
});

void test('a chunk that fades a far lamp, or asks for none, is refused', (): void => {
  assert.throws((): string => nearLampsOnly(softNearFires(faceLitLights())), /far lamp/);
  assert.throws((): string => nearLampsOnly('void main() {}'), /far lamp/);
});

void test('only a prop of The In-Between asks for a far lamp, and no ground does', (): void => {
  for (const zone of content.zones.values()) assert.equal(asksForFar(propText(zone)), zone.kind === 'void', zone.id);
  const ground: ShaderSource = physical();
  patchGroundShader(ground, 0.6);
  assert.ok(!asksForFar(ground.fragmentShader));
});

void test('every lamp a lit area can hang grows weaker with distance', (): void => {
  const lights: readonly PropLight[] = [...content.props.values()].flatMap((prop: PropDef): PropLight[] => (prop.light === null ? [] : [prop.light]));
  assert.ok(lights.length > 0);
  for (const light of lights) assert.ok(light.decay > 0);
});
