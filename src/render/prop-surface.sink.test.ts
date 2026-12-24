import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { IUniform, Material } from 'three';
import { MeshStandardMaterial, ShaderLib } from 'three';
import { withCutaway } from './prop-cutaway.ts';
import { withFade } from './prop-fade.ts';
import { patchPropShader, propLookKey, propUniforms, withPropLook } from './prop-surface.ts';
import type { PropLook, ShaderSource } from './prop-surface.ts';
import { carryLook } from './surfaces.ts';

const LOOKS: readonly PropLook[] = [
  { tileMetres: 2, wet: 0.7, ground: 0, lift: true },
  { tileMetres: null, wet: 0.7, ground: 0 },
];
const SINK: number = 2.6;

function patched(look: PropLook): ShaderSource {
  const uniforms: Record<string, IUniform> = {};
  const shader: ShaderSource = { vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader, uniforms };
  patchPropShader(shader, look);
  return shader;
}

function inOrder(text: string, parts: readonly string[]): void {
  const places: readonly number[] = parts.map((part: string): number => text.indexOf(part));
  assert.ok(places.every((place: number, index: number): boolean => place >= 0 && (index === 0 || place > (places[index - 1] ?? 0))), `${parts.join(' < ')}: ${places.join(', ')}`);
}

function count(text: string, part: string): number {
  return text.split(part).length - 1;
}

void test('only a prop that sinks breaks up below its foot, and every other prop keeps a shader with nothing left out', (): void => {
  for (const look of LOOKS) {
    const plain: ShaderSource = patched(look);
    assert.doesNotMatch(plain.vertexShader + plain.fragmentShader, /vPropBeneath|uPropSink|propSunk/);
    assert.equal(count(plain.fragmentShader, 'discard'), count(ShaderLib.physical.fragmentShader, 'discard'));
    assert.equal(plain.uniforms['uPropSink'], undefined);
    const sunk: ShaderSource = patched({ ...look, sink: SINK });
    assert.equal(sunk.uniforms['uPropSink']?.value, SINK);
    assert.equal(count(sunk.fragmentShader, 'discard'), count(plain.fragmentShader, 'discard') + 1);
  }
});

void test('a sinking prop has a program of its own, one for every depth', (): void => {
  for (const look of LOOKS) {
    assert.notEqual(propLookKey(look), propLookKey({ ...look, sink: SINK }));
    assert.equal(propLookKey({ ...look, sink: SINK }), propLookKey({ ...look, sink: SINK / 2 }));
  }
  assert.equal('uPropSink' in propUniforms({ tileMetres: 2, wet: 0, ground: 0 }), false);
});

void test('the depth is measured from the foot of each instance, and every name is declared once and set before it is read', (): void => {
  for (const look of LOOKS) {
    const { vertexShader, fragmentShader }: ShaderSource = patched({ ...look, sink: SINK });
    inOrder(vertexShader, ['varying float vPropBeneath;', 'void main() {', 'vPropWorld = propWorld.xyz;', 'vec4 propFoot = ', 'propFoot = instanceMatrix * propFoot;', 'vPropBeneath = ( modelMatrix * propFoot ).y - vPropWorld.y;']);
    inOrder(fragmentShader, ['varying float vPropBeneath;', 'uniform float uPropSink;', 'void main() {', 'vec4 diffuseColor = ', 'float propSunk = ', 'if ( propSunk > ', 'diffuseColor.rgb *= mix( 1.0, ']);
    for (const name of ['varying float vPropBeneath;', 'vec4 propFoot = ']) assert.equal(count(vertexShader, name), 1);
    for (const name of ['varying float vPropBeneath;', 'uniform float uPropSink;', 'float propSunk = ']) assert.equal(count(fragmentShader, name), 1);
  }
});

void test('the foot still breaks up on a copy that fades or opens in front of the hero', (): void => {
  const look: PropLook = { tileMetres: 2, wet: 0.7, ground: 0, sink: SINK };
  const plain: PropLook = { tileMetres: 2, wet: 0.7, ground: 0 };
  for (const dress of [withFade, withCutaway]) {
    const copy = (of: PropLook): Material => {
      const material: MeshStandardMaterial = withPropLook(new MeshStandardMaterial(), of);
      return dress(carryLook(material, material.clone()));
    };
    assert.notEqual(copy(look).customProgramCacheKey(), copy(plain).customProgramCacheKey());
    assert.match(copy(look).customProgramCacheKey(), /-sink/);
  }
});
