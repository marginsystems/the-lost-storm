import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Box3, Ray, Triangle, Vector3 } from 'three';
import type { Color } from 'three';
import { forgeDialHelm, forgeDialShoulder, forgeGateDial } from './gate-aureole.ts';

interface Casting {
  readonly bounds: Box3;
  readonly panel: Parameters<typeof forgeGateDial>[0];
  readonly face: Parameters<typeof forgeGateDial>[1];
  steelShare(): number;
  brassShare(): number;
}

function casting(): Casting {
  const bounds = new Box3();
  let area: number = 0;
  let steel: number = 0;
  let brass: number = 0;
  const face = (a: Vector3, b: Vector3, c: Vector3, colour: Color): void => {
    for (const point of [a, b, c]) bounds.expandByPoint(point);
    const size: number = new Triangle(a, b, c).getArea();
    assert.ok(size > 0);
    area += size;
    if (colour.b > 0.1 && colour.b > colour.g && colour.g > colour.r) steel += size;
    if (colour.r > colour.g && colour.g > colour.b) brass += size;
  };
  const panel = (a: Vector3, b: Vector3, c: Vector3, d: Vector3, colour: Color): void => {
    face(a, b, c, colour);
    face(c, d, a, colour);
  };
  return { face, panel, bounds, steelShare: (): number => steel / area, brassShare: (): number => brass / area };
}

void test('the dial rises above the helm and stays entirely behind the neck', (): void => {
  const ring = casting();
  forgeGateDial(ring.panel, ring.face);
  const { min, max } = ring.bounds;
  assert.ok(max.y > 0.8 && min.x < -0.66 && max.x > 0.66);
  assert.ok(max.z < -0.08);
  assert.ok(ring.steelShare() > 0.4 && ring.brassShare() > 0.02 && ring.brassShare() < 0.25);
});

void test('the coronet covers the skull and leaves the mask lens visible from the front', (): void => {
  const shell: Triangle[] = [];
  forgeDialHelm((a: Vector3, b: Vector3, c: Vector3): void => {
    shell.push(new Triangle(a, b, c));
  }, 0, 0);
  const hit = new Vector3();
  for (const point of [new Vector3(0, 0.21, 0), new Vector3(0.045, 0.20, 0.04), new Vector3(-0.045, 0.20, 0.04)]) {
    const ray = new Ray(new Vector3(point.x, 1, point.z), new Vector3(0, -1, 0));
    assert.ok(shell.some(({ a, b, c }: Triangle): boolean => ray.intersectTriangle(a, b, c, true, hit) !== null && hit.y > point.y));
  }
  const lens = new Ray(new Vector3(0, 0.124, 0.4), new Vector3(0, 0, -1));
  assert.ok(shell.every(({ a, b, c }: Triangle): boolean => lens.intersectTriangle(a, b, c, false, hit) === null || hit.z < 0.129));
});

void test('blue steel covers both shoulders with brass accents and leaves the forward swing clear', (): void => {
  for (const side of [-1, 1]) {
    const shoulder = casting();
    forgeDialShoulder(shoulder.panel, shoulder.face, side * 1.22);
    const { min, max } = shoulder.bounds;
    assert.ok((side < 0 ? -min.x : max.x) > 0.56);
    assert.ok(max.y > 0.21 && max.z < 0.23 && min.y > -0.25);
    assert.ok(shoulder.steelShare() > 0.33 && shoulder.brassShare() > 0.01 && shoulder.brassShare() < 0.2);
  }
});
