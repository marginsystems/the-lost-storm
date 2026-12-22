import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Object3D } from 'three';
import { Color, Mesh, Points, ShaderMaterial } from 'three';
import { auraRibbonKeeper, createAuraRibbons } from './aura-ribbons.ts';
import { rekey } from './effect-shapes.ts';

const FIRE: Color = new Color('#ffbe5c');

function shaders(root: Object3D): ShaderMaterial[] {
  const found: ShaderMaterial[] = [];
  root.traverse((part: Object3D): void => {
    if (!(part instanceof Mesh || part instanceof Points)) return;
    const material: unknown = part.material;
    if (material instanceof ShaderMaterial) found.push(material);
  });
  return found;
}

function programs(root: Object3D): string[] {
  return shaders(root)
    .map((material: ShaderMaterial): string => `${material.vertexShader}|${material.fragmentShader}|${material.blending}|${material.side}|${material.transparent}`)
    .toSorted();
}

void test('every shader an aura draws is prepared before the first aura is cast', (): void => {
  const worn: string[] = programs(createAuraRibbons(FIRE).group);
  assert.equal(worn.length, 2);
  assert.deepEqual(programs(auraRibbonKeeper(FIRE)), worn);
});

void test('a change of lights prepares the sparks again as well as the ribbons', (): void => {
  const keeper: Mesh = auraRibbonKeeper(FIRE);
  const before: number[] = shaders(keeper).map((material: ShaderMaterial): number => material.version);
  rekey(keeper);
  assert.deepEqual(shaders(keeper).map((material: ShaderMaterial): number => material.version), before.map((version: number): number => version + 1));
});
