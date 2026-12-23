import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3, type BufferGeometry } from 'three';
import { stoneShape } from './shot-stone.ts';

const SIZE: number = 0.28;

function reaches(rock: BufferGeometry): number[] {
  const position = rock.getAttribute('position');
  return Array.from({ length: position.count }, (_none: unknown, index: number): number => new Vector3().fromBufferAttribute(position, index).length() / SIZE);
}

void test('a thrown stone has flat broken sides and corners, not the outline of a ball', (): void => {
  const all: number[] = reaches(stoneShape(SIZE));
  const most: number = Math.max(...all);
  const least: number = Math.min(...all);
  assert.ok(most <= 1.07, `the furthest corner is at ${most}`);
  assert.ok(least > 0.45 && least < most * 0.75, `sides at ${least}, corners at ${most}`);
});

void test('its colour is dark rock, paler only where an edge has worn', (): void => {
  const albedo = stoneShape(SIZE).getAttribute('albedo');
  const light: number[] = Array.from({ length: albedo.count }, (_none: unknown, index: number): number => (albedo.getX(index) + albedo.getY(index) + albedo.getZ(index)) / 3);
  const mean: number = light.reduce((sum: number, value: number): number => sum + value, 0) / light.length;
  assert.ok(mean < 0.14, `the mean is ${mean}`);
  assert.ok(Math.max(...light) > mean * 1.8);
});

void test('every stone is the same stone, so a throw never changes shape between two frames', (): void => {
  assert.deepEqual(reaches(stoneShape(SIZE)), reaches(stoneShape(SIZE)));
});
