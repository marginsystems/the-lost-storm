import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { loadContent } from './content.ts';
import type { PropDef, SurfaceDef } from './prop-types.ts';
import type { Content, ZoneProp } from './types.ts';

const CONTENT: Content = loadContent();
const SCAN: string = 'rock_moss_set_01';
const NEAR: readonly string[] = ['boulder_', 'rock_', 'crag_', 'edge_low_'];
const WALKED: readonly string[] = ['hall_of_time', 'hideout'];

void test('every rock beside the way from the shore to the caves is the stone of the shore, not a black shape', (): void => {
  for (const zoneId of WALKED) {
    const placed: readonly ZoneProp[] = must(CONTENT.zones.get(zoneId), zoneId).props;
    const rocks: readonly PropDef[] = [...new Set(placed.map((prop: ZoneProp): string => prop.prop))]
      .filter((id: string): boolean => NEAR.some((start: string): boolean => id.startsWith(start)))
      .map((id: string): PropDef => must(CONTENT.props.get(id), id))
      .filter((prop: PropDef): boolean => prop.surfaces[SCAN] !== undefined);
    assert.ok(rocks.length > 0, zoneId);
    assert.deepEqual(rocks.filter((prop: PropDef): boolean => prop.surfaces[SCAN] !== 'shore_rock').map((prop: PropDef): string => prop.id), [], zoneId);
  }
});

void test('the cut stone of the Hall loads no picture its walls did not already load, and none of it is the near-black stone', (): void => {
  const cut: SurfaceDef = must(CONTENT.surfaces.get('hall_cut_stone'), 'hall_cut_stone');
  const wall: SurfaceDef = must(CONTENT.surfaces.get('hall_wall'), 'hall_wall');
  assert.deepEqual([cut.color, cut.normal, cut.orm], [wall.color, wall.normal, wall.orm]);
  const dark: readonly string[] = must(CONTENT.zones.get('hall_of_time'), 'hall_of_time').props
    .map((prop: ZoneProp): PropDef => must(CONTENT.props.get(prop.prop), prop.prop))
    .filter((prop: PropDef): boolean => prop.surfaces['stone'] === 'hall_stone')
    .map((prop: PropDef): string => prop.id);
  assert.deepEqual(dark, []);
});
