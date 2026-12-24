import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color, DoubleSide, FrontSide, MeshStandardMaterial } from 'three';
import { createGhostUniforms, createRigGlow, makeGhost } from './ghost-material.ts';

function sideOf(name: string, mix: number): number {
  const material: MeshStandardMaterial = new MeshStandardMaterial({ name, side: DoubleSide });
  makeGhost(material, createRigGlow(), createGhostUniforms(new Color('#45e6cc'), mix));
  return material.side;
}

void test('a tinted figure paints its skin from the outside only, so its back never shows through its chest', (): void => {
  assert.equal(sideOf('skin', 0.9), FrontSide);
  assert.equal(sideOf('netted_skin', 0.9), FrontSide);
});

void test('clothes keep their inside, and so does the skin of a player drawn in true colours', (): void => {
  assert.equal(sideOf('leather', 0.9), DoubleSide);
  assert.equal(sideOf('skin', 0), DoubleSide);
});
