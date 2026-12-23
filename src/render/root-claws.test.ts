import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BufferAttribute, BufferGeometry, InterleavedBufferAttribute, IUniform } from 'three';
import { Color } from 'three';
import { clawGeometry, createRootClaws, ROOT_CLAWS } from './root-claws.ts';

type Values = BufferAttribute | InterleavedBufferAttribute;

interface Point {
  readonly out: number;
  readonly bright: number;
}

function strengthOf(uniforms: Readonly<Record<string, IUniform>>, name: string): number {
  return Number(uniforms[name]?.value);
}

function points(geometry: BufferGeometry): readonly Point[] {
  const at: Values = geometry.getAttribute('position');
  const albedo: Values = geometry.getAttribute('albedo');
  return Array.from({ length: at.count }, (_: unknown, index: number): Point => ({ out: Math.hypot(at.getX(index), at.getZ(index)), bright: Math.max(albedo.getX(index), albedo.getY(index), albedo.getZ(index)) }));
}

void test('only the points of the claws carry light, right at the legs they hold', (): void => {
  const lit: readonly Point[] = points(clawGeometry()).filter(({ bright }: Point): boolean => bright > 1);
  assert.ok(lit.length >= ROOT_CLAWS.claws);
  for (const { out } of lit) assert.ok(out < ROOT_CLAWS.foot / 2, `${out} m out`);
});

void test('the bark is dull and rough, with no bright outline', (): void => {
  const uniforms: Readonly<Record<string, IUniform>> = createRootClaws(new Color('#d08a5a')).material.uniforms;
  assert.ok(strengthOf(uniforms, 'uGrain') >= 1);
  assert.ok(strengthOf(uniforms, 'uShine') < 0.1);
  assert.ok(strengthOf(uniforms, 'uRim') < 0.1);
});

void test('every claw grows side thorns of its own', (): void => {
  const { claws, steps, sides, thornSteps, thornSides }: Readonly<Record<'claws' | 'steps' | 'sides' | 'thornSteps' | 'thornSides', number>> = ROOT_CLAWS;
  const thorns: readonly number[] = ROOT_CLAWS.thorns;
  const count: number = clawGeometry().getAttribute('position').count;
  assert.equal(count, claws * ((steps + 1) * sides + thorns.length * (thornSteps + 1) * thornSides));
  assert.ok(thorns.length > 0);
});
