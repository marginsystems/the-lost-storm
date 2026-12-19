import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CRESTS } from '../../sim/content/regalia.ts';
import { forgeCrest } from './boss-crest.ts';
import { forgeMantle } from './boss-mantle.ts';
import { releaseInlay, type Inlay } from './inlay.ts';

void test('every insignia has distinct crown and mantle geometry even without colour', (): void => {
  for (const forge of [forgeCrest, forgeMantle]) {
    const shapes: Set<string> = new Set();
    for (const form of CRESTS) {
      const mesh: Inlay = forge({ form, metal: '#998877', gem: '#aabbcc' });
      const points = mesh.geometry.getAttribute('position');
      assert.ok(points.count > 0 && points.count < 3600);
      assert.ok(points.array.every(Number.isFinite));
      shapes.add(points.array.join(','));
      releaseInlay(mesh);
    }
    assert.equal(shapes.size, 12);
  }
});
