import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Material } from 'three';
import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, PropDef } from '../../sim/content/types.ts';
import { CUTAWAY } from './prop-cutaway.ts';
import { lookOf, propLookKey } from './prop-surface.ts';
import type { PropLook } from './prop-surface.ts';
import { instancedProp, SHORE_PROPS } from './shore-props.ts';
import type { Placed, ShoreBatch } from './shore-props.ts';

const content: Content = loadContent();
const placed: readonly Placed[] = [{ placed: { prop: 'crag_a', x: 0, z: 0, sink: 0, rotationDegrees: 0, scale: 1 }, scale: 1 }];
const TALL: number = CUTAWAY.tallFrom * 2;
const LOW: number = CUTAWAY.tallFrom / 2;

function stoneOf(height: number, tint: string | null): MeshStandardMaterial {
  const def: PropDef | undefined = content.props.get('crag_a');
  if (def === undefined) throw new Error('no crag_a prop');
  const model: Group = new Group();
  model.add(new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial()));
  const batch: ShoreBatch = instancedProp(content, { ...def, surfaces: {}, height, tint }, model, placed);
  const made: Material | Material[] | undefined = batch.meshes[0]?.material;
  if (!(made instanceof MeshStandardMaterial)) throw new Error('no stone material');
  return made;
}

void test('a tall shore rock keeps the wet stone look of a low one, tinted or not, and can still be seen through', (): void => {
  for (const tint of [null, '#c6ccd6']) {
    const low: PropLook | undefined = lookOf(stoneOf(LOW, tint));
    const tall: MeshStandardMaterial = stoneOf(TALL, tint);
    assert.ok(low !== undefined);
    assert.deepEqual(lookOf(tall), low);
    assert.equal(low.wet, SHORE_PROPS.dressing.wet);
    assert.ok(tall.customProgramCacheKey().startsWith(propLookKey(low)));
    assert.match(tall.customProgramCacheKey(), /cutaway/);
  }
});
