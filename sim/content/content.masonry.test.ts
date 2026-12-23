import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { loadContent } from './content.ts';
import type { PropDef, SurfaceDef } from './prop-types.ts';
import type { Content } from './types.ts';

const CONTENT: Content = loadContent();
const LAID: readonly string[] = ['wall_ruin', 'wall_low_ruin', 'pillar', 'rubble_large', 'rubble_small', 'loose_blocks'].map((name: string): string => `models/world/${name}.glb`);
const WHOLE_WALL: string = 'textures/castle_wall_color.webp';

function surface(id: string): SurfaceDef {
  return must(CONTENT.surfaces.get(id), id);
}

void test('a block of a ruin wears plain stone, never the picture of a whole wall', (): void => {
  const laid: readonly PropDef[] = [...CONTENT.props.values()].filter((prop: PropDef): boolean => LAID.includes(prop.model));
  assert.ok(laid.length > LAID.length);
  const small: readonly string[] = laid.filter((prop: PropDef): boolean => prop.surfaces['stone'] !== undefined && surface(prop.surfaces['stone']).color === WHOLE_WALL).map((prop: PropDef): string => prop.id);
  assert.deepEqual(small, []);
});

void test('the blocks of the Hall and of the streets are one stone in two shades', (): void => {
  const [hall, street]: readonly [SurfaceDef, SurfaceDef] = [surface('cut_block'), surface('street_block')];
  assert.deepEqual([hall.color, hall.normal, hall.metres], [street.color, street.normal, street.metres]);
  assert.notEqual(hall.tint, street.tint);
});
