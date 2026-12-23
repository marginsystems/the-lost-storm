import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { loadContent } from './content.ts';
import type { PropDef, SurfaceDef } from './prop-types.ts';
import type { Content } from './types.ts';

const CONTENT: Content = loadContent();
const URNS: readonly string[] = ['cache_urn', 'cache_urn_square'];

void test('the urns of the caves are fired clay, not bare grey blocks, and break into clay', (): void => {
  for (const id of URNS) {
    const urn: PropDef = must(CONTENT.props.get(id), id);
    assert.deepEqual(Object.values(urn.surfaces), ['fired_clay'], id);
    const shards: PropDef = must(CONTENT.props.get(must(urn.cache?.opened, `${id} leaves shards`)), 'shards');
    assert.deepEqual(Object.values(shards.surfaces), ['fired_clay'], id);
  }
});

void test('fired clay loads no picture that the bones in the same caves do not already load', (): void => {
  const clay: SurfaceDef = must(CONTENT.surfaces.get('fired_clay'), 'fired_clay');
  const bone: SurfaceDef = must(CONTENT.surfaces.get('bone'), 'bone');
  assert.deepEqual([clay.color, clay.normal, clay.orm], [bone.color, bone.normal, bone.orm]);
});
