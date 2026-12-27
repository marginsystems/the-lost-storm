import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ZoneProp } from '../../sim/content/zone-types.ts';
import { Vector2 } from 'three';
import { CAUSEWAY_LIMIT } from '../../sim/content/causeways.ts';
import { loadContent } from '../../sim/content/content.ts';
import { must } from '../../test/support.ts';
import { CAUSEWAYS, DRAPE_SURFACE } from './causeway.ts';
import { weave } from './standards.ts';
import { liftAt } from './terrain-lift.ts';
import { zoneSurfaces } from './zone-assets.ts';

const content = loadContent();

void test('each loose cloth span ties to standing posts, keeps its weave loaded and clears the player', (): void => {
  for (const road of CAUSEWAYS.values()) {
    const zone = must(content.zones.get(road.id), road.id);
    for (const span of road.drapes) {
      assert.ok(zoneSurfaces(content, zone).has(DRAPE_SURFACE));
      for (const [x, z] of [[span.x, span.z], [span.endX, span.endZ]]) {
        const anchor = must(zone.props.find((prop: ZoneProp): boolean => prop.x === x && prop.z === z), 'anchor');
        assert.ok(['castle_column', 'post_lantern_lit_wide'].includes(anchor.prop));
      }
      const linen = weave(zone, span);
      const position = linen.geometry.getAttribute('position');
      const first: number[] = Array.from(position.array);
      linen.update(1, new Vector2(4, -5), 1);
      assert.notDeepEqual(first, Array.from(position.array));
      assert.equal(first[0], position.getX(0));
      assert.equal(first[1], position.getY(0));
      assert.equal(first[2], position.getZ(0));
      for (let i: number = 0; i < position.count; ++i) {
        const ground: number = zone.floorHeight + liftAt(zone, position.getX(i), position.getZ(i));
        assert.ok(position.getY(i) - ground >= CAUSEWAY_LIMIT.minClearance);
      }
      linen.update(3, new Vector2(3, 8), 0);
      assert.deepEqual(first, Array.from(position.array));
      linen.geometry.dispose();
    }
  }
});
