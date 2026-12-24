import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { IUniform } from 'three';
import { ShaderLib } from 'three';
import type { SurfaceDef, SurfaceGem } from '../../sim/content/prop-types.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, PropDef } from '../../sim/content/types.ts';
import { unsafeGlsl } from '../../test/glsl-support.ts';
import { must } from '../../test/support.ts';
import { GEM_HEAD, GEM_SHADE, gemUniforms } from './prop-gem.ts';
import { patchPropShader, propLookKey, type PropLook, type ShaderSource } from './prop-surface.ts';

const GEM: SurfaceGem = { color: '#8040ff', strength: 2, roughness: 0.3 };
const PLAIN: PropLook = { tileMetres: 1, wet: 0.4, ground: 0 };
const CRYSTAL_MODELS: ReadonlySet<string> = new Set<string>(['models/cave/crystal_purple.glb', 'models/cave/crystal_cluster.glb']);

function patched(look: PropLook): ShaderSource {
  const uniforms: Record<string, IUniform> = {};
  const shader: ShaderSource = { vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader, uniforms };
  patchPropShader(shader, look);
  return shader;
}

void test('a gem is lit from inside, and any other prop keeps the shader it had', (): void => {
  const gem: ShaderSource = patched({ ...PLAIN, gem: GEM });
  assert.ok(gem.fragmentShader.includes(GEM_SHADE));
  assert.ok(gem.fragmentShader.indexOf(GEM_HEAD) < gem.fragmentShader.indexOf('void main() {'));
  assert.ok(gem.fragmentShader.indexOf('float propAbove') < gem.fragmentShader.indexOf(GEM_SHADE));
  assert.ok(gem.fragmentShader.indexOf(GEM_SHADE) < gem.fragmentShader.indexOf('#include <lights_physical_fragment>'));
  assert.ok(gem.uniforms['uGemColor'] !== undefined);
  const plain: ShaderSource = patched(PLAIN);
  assert.doesNotMatch(plain.fragmentShader, /gem[A-Z]/);
  assert.notEqual(propLookKey({ ...PLAIN, gem: GEM }), propLookKey(PLAIN));
});

void test('two gems of different colours share one shader', (): void => {
  const other: SurfaceGem = { color: '#40c0ff', strength: 1, roughness: 0.2 };
  assert.equal(propLookKey({ ...PLAIN, gem: GEM }), propLookKey({ ...PLAIN, gem: other }));
  assert.equal(patched({ ...PLAIN, gem: GEM }).fragmentShader, patched({ ...PLAIN, gem: other }).fragmentShader);
  assert.notDeepEqual(gemUniforms(GEM).uGemColor.value, gemUniforms(other).uGemColor.value);
});

void test('the shine at the edges of a gem is paler than its body, never darker', (): void => {
  const { uGemColor, uGemPale } = gemUniforms(GEM);
  for (const axis of ['x', 'y', 'z'] as const) assert.ok(uGemPale.value[axis] >= uGemColor.value[axis]);
});

void test('the gem shader raises no unclamped number and closes every bracket', (): void => {
  const source: string = `${GEM_HEAD}\n${GEM_SHADE}`;
  assert.deepEqual(unsafeGlsl(source), []);
  assert.equal(source.split('(').length, source.split(')').length);
  assert.equal(source.split('{').length, source.split('}').length);
});

void test('every prop made from a crystal model wears a gem', (): void => {
  const content: Content = loadContent();
  const crystals: readonly PropDef[] = [...content.props.values()].filter((prop: PropDef): boolean => CRYSTAL_MODELS.has(prop.model));
  assert.ok(crystals.length > 0);
  for (const prop of crystals) {
    const worn: readonly SurfaceDef[] = Object.values(prop.surfaces).map((id: string): SurfaceDef => must(content.surfaces.get(id), id));
    assert.ok(worn.length > 0 && worn.every((surface: SurfaceDef): boolean => surface.gem !== undefined), prop.id);
  }
});
