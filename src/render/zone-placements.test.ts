import assert from 'node:assert/strict';
import { test } from 'node:test';
import footprints from '../../data/footprints.json' with { type: 'json' };
import trees from '../../data/winter-trees.json' with { type: 'json' };
import { appearance, fadeWholeProp, modelChoices } from './zone-placements.ts';

void test('even foreground winter trees use the local triangle cutaway', (): void => {
  for (const tree of trees) assert.equal(fadeWholeProp(tree.model, true), false);
  assert.equal(fadeWholeProp('wall', true), true);
  assert.equal(fadeWholeProp('wall', false), false);
});

void test('winter trees vary by site, retain authored height and repeat on reload', (): void => {
  const heights: Map<string, number> = new Map(Object.entries(footprints).map(([model, entry]): [string, number] => [model, entry.height]));
  for (const tree of trees) {
    const seen: Set<string> = new Set();
    assert.equal(heights.get(tree.model), tree.height);
    for (let x: number = 0; x < 32; x++) {
      const look = appearance(tree.model, 1.15, x, 42);
      assert.deepEqual(look, appearance(tree.model, 1.15, x, 42));
      assert.ok(Math.abs((heights.get(look.model) ?? 0) * look.scale - tree.height * 1.15) < 0.001);
      seen.add(look.model);
    }
    assert.deepEqual(seen, new Set(modelChoices(tree.model)));
    assert.ok(seen.size >= 3);
  }
  assert.deepEqual(appearance('stone', 2, 1, 3), { model: 'stone', scale: 2 });
});
