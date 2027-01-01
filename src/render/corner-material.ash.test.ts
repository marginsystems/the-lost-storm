import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { IUniform } from 'three';
import { MeshStandardMaterial, ShaderLib, Vector4 } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { MonsterDef } from '../../sim/content/types.ts';
import { must } from '../../test/support.ts';
import { BARE_SKIN } from './bare-skin.ts';
import { CORNER_SOURCE, wearCorners } from './corner-material.ts';
import type { EnemyShader } from './enemy-finish.ts';
import { ASH, finishEnemy } from './enemy-finish.ts';

const ENEMIES: readonly MonsterDef[] = [...loadContent().monsters.values()];

function enemyOf(bone: boolean): MonsterDef {
  return must(ENEMIES.find((enemy: MonsterDef): boolean => (enemy.bodyMaterial === 'bone') === bone), 'enemy');
}

function shaded(material: MeshStandardMaterial): EnemyShader {
  const shader: EnemyShader = { vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader, uniforms: {} };
  const compile: unknown = Reflect.get(material, 'onBeforeCompile');
  if (typeof compile !== 'function') throw new TypeError('missing onBeforeCompile');
  Reflect.apply(compile, material, [shader, null]);
  return shader;
}

function pallorOf({ uniforms }: EnemyShader): number {
  const patina: IUniform | undefined = uniforms['uPatina'];
  assert.ok(patina?.value instanceof Vector4);
  return patina.value.w;
}

function pale(name: string, enemy: MonsterDef): number {
  const material: MeshStandardMaterial = new MeshStandardMaterial({ name });
  finishEnemy(material, enemy);
  return pallorOf(shaded(material));
}

void test('the bare skin of an enemy drawn in one piece goes as pale as the same skin drawn on its own', (): void => {
  const enemy: MonsterDef = enemyOf(false);
  const joined: MeshStandardMaterial = CORNER_SOURCE.clone();
  wearCorners(joined, false);
  finishEnemy(joined, enemy);
  const { fragmentShader }: EnemyShader = shaded(joined);
  const bare: number = pale(BARE_SKIN, enemy);
  assert.equal(bare, ASH.skin);
  const painted: string = `#define ${ASH.share} ( vFinish.a > 0.5 ? ${bare} : ${ASH.material} )`;
  assert.ok(fragmentShader.includes(painted));
  assert.ok(fragmentShader.indexOf(painted) < fragmentShader.indexOf(`#ifndef ${ASH.share}`));
  assert.ok(fragmentShader.indexOf('varying vec4 vFinish;') < fragmentShader.indexOf(`if (${ASH.share} > 0.0)`));
});

void test('the rest of an enemy, and an enemy of bone, keep the share they have on their own', (): void => {
  for (const bone of [false, true]) {
    const enemy: MonsterDef = enemyOf(bone);
    const joined: MeshStandardMaterial = CORNER_SOURCE.clone();
    wearCorners(joined, false);
    finishEnemy(joined, enemy);
    assert.equal(pallorOf(shaded(joined)), pale('MI_Eyes', enemy));
    assert.equal(pale('MI_Eyes', enemy) > 0, bone);
  }
});

function named(source: string, pattern: RegExp): string[] {
  return [...new Set<string>([...source.matchAll(pattern)].map((found: RegExpMatchArray): string => found[1] ?? ''))].toSorted();
}

void test('everything an enemy carries on its body is taken off its clothes again', (): void => {
  const joined: MeshStandardMaterial = CORNER_SOURCE.clone();
  wearCorners(joined, false);
  finishEnemy(joined, enemyOf(true));
  const { fragmentShader }: EnemyShader = shaded(joined);
  const [before, marks, after]: readonly string[] = fragmentShader.split(/#include <normal_fragment_maps>|if \( vTone\.a > /);
  const kept: string = must(must(before, 'before').split('#include <normal_fragment_begin>')[1], 'kept');
  const back: string = must(must(after, 'after').split('#include <clearcoat_normal_fragment_begin>')[0], 'back');
  const own: ReadonlySet<string> = new Set<string>(named(must(marks, 'marks'), /\b(?:float|vec[234]|bool|int)\s+(\w+)/g));
  const changed: string[] = named(must(marks, 'marks'), /\b([a-z]\w*)(?:\.\w+)?\s*[-+*/]?=(?!=)/gi).filter((name: string): boolean => !own.has(name));
  assert.deepEqual(changed, ['diffuseColor', 'metalnessFactor', 'normal', 'roughnessFactor', 'totalEmissiveRadiance']);
  for (const name of changed) {
    assert.ok(new RegExp(`\\b${name}\\b`).test(kept), `${name} is kept`);
    assert.ok(new RegExp(`\\b${name}(?:\\.\\w+)? = worn`).test(back), `${name} is put back`);
  }
});
