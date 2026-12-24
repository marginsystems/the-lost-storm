import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color, MeshStandardMaterial, ShaderLib, Vector3, Vector4 } from 'three';
import type { IUniform } from 'three';
import type { BodyGloss, RigCoat } from '../../sim/content/coat-types.ts';
import { COAT_KINDS } from '../../sim/content/coat-types.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { InnerLight } from '../../sim/content/rig-types.ts';
import type { MonsterDef } from '../../sim/content/types.ts';
import { must } from '../../test/support.ts';
import { finishEnemy } from './enemy-finish.ts';
import type { BodySkin, EnemyShader } from './enemy-finish.ts';

type Declared = ReadonlyMap<string, string>;

const RAT: MonsterDef = must(loadContent().monsters.get('rat'), 'rat');
const COAT: RigCoat = { kind: 'bone', dull: 0, pale: '#8a8069', depth: 1, marks: 1, rim: 0, bare: [], eyes: { color: '#ff7a22', part: null, at: [0, 2, 0], size: 0.01 } };
const GLOSS: BodyGloss = { cloth: 0.9, skin: 0.6, raw: 0.4, gilt: 0.7 };
const LIGHT: InnerLight = { color: '#ff4a14', paint: [1, -1.6, -1.2], strength: 3, core: 1, coreGain: 1, from: 0.01, full: 0.05, low: 1.2, high: 1.9, facets: 18, crown: { at: [0, 2, 0], reach: 0.2, cells: 17 } };
const SKINS: readonly BodySkin[] = [{}, { gloss: GLOSS }, ...COAT_KINDS.map((kind: RigCoat['kind']): BodySkin => ({ coat: { ...COAT, kind }, gloss: GLOSS }))];
const OURS: RegExp = /^(?:(?:coat|crown|gloss|wound|inner)[A-Z]|u(?:Coat|Crown|Gloss|Wound|Inner|Blood|Hide|Patina)|v(?:CoatUp|Dread|InnerBreath)$)/;

function finished(skin: BodySkin): EnemyShader {
  const material: MeshStandardMaterial = new MeshStandardMaterial();
  finishEnemy(material, RAT, undefined, LIGHT, undefined, undefined, skin);
  const shader: EnemyShader = { vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader, uniforms: {} };
  const compile: unknown = Reflect.get(material, 'onBeforeCompile');
  if (typeof compile !== 'function') throw new TypeError('missing onBeforeCompile');
  Reflect.apply(compile, material, [shader, null]);
  return shader;
}

function declared(source: string, kind: 'uniform' | 'varying'): Declared {
  return new Map<string, string>([...source.matchAll(new RegExp(`^\\s*${kind}\\s+(\\w+)\\s+(\\w+)\\s*;`, 'gm'))].map(([, type = '', name = '']: RegExpExecArray): [string, string] => [name, type]));
}

function strayNames(source: string): readonly string[] {
  const scopes: Set<string>[] = [new Set<string>()];
  const stray: Set<string> = new Set<string>();
  for (const [token, type, name = ''] of source.matchAll(/[{}]|\b(?:(float|int|bool|vec[234]|mat[234])\s+)?([A-Za-z_]\w*)\b/g)) {
    if (token === '{') scopes.push(new Set<string>());
    else if (token === '}') scopes.pop();
    else if (type !== undefined) scopes.at(-1)?.add(name);
    else if (OURS.test(name) && !scopes.some((scope: Set<string>): boolean => scope.has(name))) stray.add(name);
  }
  return [...stray];
}

function holds(type: string, { value }: IUniform<unknown>): boolean {
  if (type === 'float') return typeof value === 'number';
  if (type === 'vec3') return value instanceof Vector3 || value instanceof Color;
  return type === 'vec4' && value instanceof Vector4;
}

void test('the name check finds a name that was never declared, or only inside a block that has closed', (): void => {
  assert.deepEqual(strayNames('float coatH = 1.0; { float coatLift = coatH; }'), []);
  assert.deepEqual(strayNames('{ float coatLift = 1.0; } vec3 a = vec3(coatLift, coatH, uCoatRim);'), ['coatLift', 'coatH', 'uCoatRim']);
});

void test('every name an enemy shader uses is declared before it, in a block that is still open', (): void => {
  for (const skin of SKINS) {
    const { fragmentShader, vertexShader }: EnemyShader = finished(skin);
    assert.deepEqual(strayNames(vertexShader), []);
    assert.deepEqual(strayNames(fragmentShader), []);
  }
});

void test('every varying an enemy shader reads is written by the other stage under the same type', (): void => {
  for (const skin of SKINS) {
    const { fragmentShader, vertexShader }: EnemyShader = finished(skin);
    const written: Declared = declared(vertexShader, 'varying');
    for (const [name, type] of declared(fragmentShader, 'varying')) {
      assert.equal(written.get(name), type, name);
      assert.match(vertexShader, new RegExp(`\\b${name} = `));
    }
  }
});

void test('every uniform an enemy shader adds is bound to a value of its type', (): void => {
  const known: Declared = new Map<string, string>([...declared(ShaderLib.physical.vertexShader, 'uniform'), ...declared(ShaderLib.physical.fragmentShader, 'uniform')]);
  for (const skin of SKINS) {
    const { fragmentShader, uniforms, vertexShader }: EnemyShader = finished(skin);
    const added: readonly [string, string][] = [...declared(vertexShader, 'uniform'), ...declared(fragmentShader, 'uniform')].filter(([name]: [string, string]): boolean => !known.has(name));
    assert.ok(added.length > 0);
    for (const [name, type] of added) assert.ok(holds(type, must(uniforms[name], name)), `${name} is not a ${type}`);
  }
});

void test('a body with no crown and no gloss is told so by zeros alone', (): void => {
  const material: MeshStandardMaterial = new MeshStandardMaterial();
  finishEnemy(material, RAT);
  const shader: EnemyShader = { vertexShader: '', fragmentShader: '', uniforms: {} };
  const compile: unknown = Reflect.get(material, 'onBeforeCompile');
  if (typeof compile !== 'function') throw new TypeError('missing onBeforeCompile');
  Reflect.apply(compile, material, [shader, null]);
  for (const name of ['uCrown', 'uGloss']) {
    const value: unknown = shader.uniforms[name]?.value;
    assert.deepEqual(value instanceof Vector4 ? value.toArray() : null, [0, 0, 0, 0], name);
  }
});
