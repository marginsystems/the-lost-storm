import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { loadContent } from './content.ts';
import type { PropDef, SurfaceDef } from './prop-types.ts';
import type { Content } from './types.ts';

const CONTENT: Content = loadContent();
const CAVE: string = 'cave_';

function surface(id: string): SurfaceDef {
  return must(CONTENT.surfaces.get(id), id);
}

void test('the wood of every cave prop is timber a lamp can light up', (): void => {
  const wooden: readonly PropDef[] = [...CONTENT.props.values()].filter((prop: PropDef): boolean => prop.id.startsWith(CAVE) && prop.surfaces['wood'] !== undefined);
  assert.ok(wooden.length > 8);
  assert.deepEqual(wooden.filter((prop: PropDef): boolean => prop.surfaces['wood'] !== 'mine_timber').map((prop: PropDef): string => prop.id), []);
});

void test('mine timber loads no picture that wet planks do not already load', (): void => {
  const timber: SurfaceDef = surface('mine_timber');
  const planks: SurfaceDef = surface('wet_planks');
  assert.deepEqual([timber.color, timber.normal, timber.orm], [planks.color, planks.normal, planks.orm]);
});
