import assert from 'node:assert/strict';
import { test } from 'node:test';
import raw from '../../data/descent-scenes.json' with { type: 'json' };
import { must } from '../../test/support.ts';
import { PATH } from '../world/descent-path.ts';
import { loadContent } from './content.ts';
import { DESCENT_SCENES, readDescentScenes } from './descent-scenes.ts';

void test('trail pairs stay on adjacent shoulder tiles and never add a collision body, reward or light', (): void => {
  const content = loadContent();
  for (const { trail } of DESCENT_SCENES.scenes.values()) {
    for (const { main, detail, spacing } of trail) {
      assert.ok(spacing > PATH.cell / 2 && spacing < PATH.cell, main);
      for (const id of [main, detail]) {
        const prop = must(content.props.get(id), id);
        assert.deepEqual(prop.footprints, [], id);
        assert.equal(prop.blockRadius, 0, id);
        assert.equal(prop.light, null, id);
        assert.ok(!prop.cache, id);
      }
    }
  }
});

void test('missing and empty trail kits fail at content load', (): void => {
  assert.throws((): void => { readDescentScenes({ ...raw, trails: [] }); }, /id of a trail/);
  assert.throws((): void => { readDescentScenes({ ...raw, trails: [{ id: 'mine', pairs: [] }] }); }, /roadside details/);
});
