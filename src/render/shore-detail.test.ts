import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DataTexture, MeshStandardMaterial } from 'three';
import { weatheredRock } from './rock-weather.ts';
import type { ShoreDetail } from './shore-detail.ts';
import { createShoreDetail, SHORE_DETAIL } from './shore-detail.ts';
import { ShoreGroundMaterial } from './shore-ground.ts';

const FULL: number = SHORE_DETAIL.fineFrom;
const LESS: number = SHORE_DETAIL.fineFrom / 2;

interface Shore {
  readonly ground: ShoreGroundMaterial;
  readonly rock: MeshStandardMaterial;
  readonly detail: ShoreDetail;
  readonly looks: () => readonly string[];
  readonly versions: () => readonly number[];
}

function shore(phone: boolean): Shore {
  const ground: ShoreGroundMaterial = new ShoreGroundMaterial({});
  ground.setFine(!phone);
  const rock: MeshStandardMaterial = weatheredRock(new MeshStandardMaterial(), new DataTexture(new Uint8Array(4), 1, 1), !phone, 2);
  const materials: readonly MeshStandardMaterial[] = [ground, rock];
  return {
    ground,
    rock,
    detail: createShoreDetail(phone, ground, (): readonly MeshStandardMaterial[] => [rock]),
    looks: (): readonly string[] => materials.map((material: MeshStandardMaterial): string => Object.keys(material.defines ?? {}).toSorted().join(' ')),
    versions: (): readonly number[] => materials.map((material: MeshStandardMaterial): number => material.version),
  };
}

void test('the shore lends the detail of the next level to the shaders built ahead, then draws on as before', (): void => {
  for (const [now, next] of [[FULL, LESS], [LESS, FULL]] as const) {
    const { detail, looks, versions } = shore(false);
    detail.show(next);
    const wanted: readonly string[] = looks();
    detail.show(now);
    const shown: readonly string[] = looks();
    const before: readonly number[] = versions();
    assert.notDeepEqual(shown, wanted);
    assert.deepEqual(detail.lend(next, looks), wanted);
    assert.deepEqual(looks(), shown);
    assert.ok(versions().every((version: number, index: number): boolean => version > (before[index] ?? Infinity)));
    detail.show(next);
    assert.deepEqual(looks(), wanted);
  }
});

void test('a level with the same detail leaves every material of the shore as it is', (): void => {
  const { detail, versions } = shore(false);
  const before: readonly number[] = versions();
  detail.lend(FULL, (): void => assert.deepEqual(versions(), before));
  assert.deepEqual(versions(), before);
});

void test('the shore gets its own detail back when building ahead fails', (): void => {
  const { detail, looks } = shore(false);
  const shown: readonly string[] = looks();
  assert.throws((): void => detail.lend(LESS, (): void => {
    throw new Error('context lost');
  }));
  assert.deepEqual(looks(), shown);
  assert.equal(detail.fine(), true);
});

void test('a phone never draws nor prepares the fine detail', (): void => {
  const { detail, looks } = shore(true);
  const plain: readonly string[] = looks();
  detail.show(FULL);
  assert.deepEqual(looks(), plain);
  assert.deepEqual(detail.lend(FULL, looks), plain);
  assert.equal(detail.fine(), false);
});
