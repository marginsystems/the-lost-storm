import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Document, type Node, type Skin } from '@gltf-transform/core';
import { must } from '../test/support.ts';
import { addDrapeBones, DRAPE_CHAINS, DRAPE_RIG, drapeBones, drapeShares, strongest, type Shares } from './mage-drape-rig.ts';

const HIPS: Shares = new Map<string, number>([[DRAPE_RIG.hips, 1]]);
const HIP_HEIGHT: number = 0.8;

function total(shares: Shares): number {
  return [...shares.values()].reduce((sum: number, share: number): number => sum + share, 0);
}

function body(): Document {
  const document: Document = new Document();
  const buffer = document.createBuffer();
  const hips: Node = document.createNode(DRAPE_RIG.hips).setTranslation([0, HIP_HEIGHT, 0]);
  document.createScene().addChild(hips);
  const inverse: Float32Array = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, -HIP_HEIGHT, 0, 1]);
  document.createSkin().addJoint(hips).setInverseBindMatrices(document.createAccessor().setType('MAT4').setArray(inverse).setBuffer(buffer));
  return document;
}

void test('the drape bones hang from the hips, one below the other, and are added once', (): void => {
  const document: Document = body();
  assert.equal(addDrapeBones(document), true);
  assert.equal(addDrapeBones(document), false);
  const skin: Skin = must(document.getRoot().listSkins()[0], 'skin');
  const joints: readonly Node[] = skin.listJoints();
  assert.equal(joints.length, 1 + DRAPE_CHAINS.length * DRAPE_RIG.heads.length);
  assert.equal(must(skin.getInverseBindMatrices(), 'inverse binds').getCount(), joints.length);
  for (const chain of DRAPE_CHAINS) {
    let above: Node = must(joints[0], 'hips');
    drapeBones(chain).forEach((name: string, link: number): void => {
      const bone: Node = must(joints.find((joint: Node): boolean => joint.getName() === name), name);
      assert.equal(bone.getParentNode(), above, name);
      assert.ok(Math.abs(bone.getWorldTranslation()[1] - must(DRAPE_RIG.heads[link], name)) < 1e-6, name);
      above = bone;
    });
  }
});

void test('a drape is held by the clothes at the waist and by its own bones below the hips', (): void => {
  for (let degrees: number = 0; degrees < 360; degrees += 13) {
    for (let height: number = 0.2; height < 1.2; height += 0.03) {
      const shares: Shares = drapeShares(degrees, height, DRAPE_CHAINS, (): Shares => HIPS);
      assert.ok(Math.abs(total(shares) - 1) < 1e-6, `${degrees} ${height}`);
      if (height >= DRAPE_RIG.waist) assert.deepEqual([...shares.keys()], [DRAPE_RIG.hips]);
      if (height <= DRAPE_RIG.free) assert.equal(shares.has(DRAPE_RIG.hips), false);
    }
  }
});

void test('neighbouring points of a drape are never held by far apart bones', (): void => {
  const step: number = 1;
  for (let degrees: number = 0; degrees < 264; degrees += step) {
    const here: Shares = drapeShares(degrees, 0.5, DRAPE_CHAINS, (): Shares => HIPS);
    const next: Shares = drapeShares(degrees + step, 0.5, DRAPE_CHAINS, (): Shares => HIPS);
    const joints: ReadonlySet<string> = new Set<string>([...here.keys(), ...next.keys()]);
    const jump: number = Math.max(...[...joints].map((joint: string): number => Math.abs((here.get(joint) ?? 0) - (next.get(joint) ?? 0))));
    assert.ok(jump < 0.05, `${degrees}: ${jump}`);
  }
});

void test('a vertex keeps its four strongest joints and they sum to one', (): void => {
  const kept = strongest(new Map<string, number>([['a', 0.4], ['b', 0.05], ['c', 0.25], ['d', 0.2], ['e', 0.1]]));
  assert.deepEqual(kept.map(([joint]: readonly [string, number]): string => joint), ['a', 'c', 'd', 'e']);
  assert.ok(Math.abs(kept.reduce((sum: number, [, share]: readonly [string, number]): number => sum + share, 0) - 1) < 1e-9);
  assert.throws((): unknown => strongest(new Map<string, number>()));
});
