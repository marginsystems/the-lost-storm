import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { ShoreProp, VoidShore } from '../../sim/content/story-types.ts';
import type { Content, PropDef } from '../../sim/content/types.ts';
import { SHORE_PROPS } from './shore-props.ts';

const content: Content = loadContent();
const ROCK_MODELS: RegExp = /\/(rock_set_\d+|crag_\w+|stone_(blunt|split)|standing_stone_\w+)\.glb$/;
const TREE_MODELS: RegExp = /\/dead_tree_\w+\.glb$|\/dead_log\.glb$/;

function shoreDefs(): PropDef[] {
  const shore: VoidShore | null | undefined = content.zones.get('between')?.void?.shore;
  if (shore === null || shore === undefined) throw new Error('no shore');
  const ids: Set<string> = new Set<string>([...shore.props.map((placed: ShoreProp): string => placed.prop), ...(shore.path?.rubble ?? [])]);
  return [...ids].map((id: string): PropDef => {
    const def: PropDef | undefined = content.props.get(id);
    if (def === undefined) throw new Error(`no prop ${id}`);
    return def;
  });
}

function wears(def: PropDef, surface: string): boolean {
  const worn: readonly string[] = Object.values(def.surfaces);
  return worn.length > 0 && worn.every((id: string): boolean => id === surface);
}

void test('every rock on the shore, down to the stones along the road, is the same wet stone', (): void => {
  const rocks: PropDef[] = shoreDefs().filter((def: PropDef): boolean => ROCK_MODELS.test(def.model));
  assert.ok(rocks.length > 0);
  assert.deepEqual(rocks.filter((def: PropDef): boolean => !wears(def, 'shore_rock')).map((def: PropDef): string => def.id), []);
});

void test('every tree and log on the shore is the same grey driftwood', (): void => {
  const trees: PropDef[] = shoreDefs().filter((def: PropDef): boolean => TREE_MODELS.test(def.model));
  assert.ok(trees.length > 0);
  assert.deepEqual(trees.filter((def: PropDef): boolean => !wears(def, 'shore_bark')).map((def: PropDef): string => def.id), []);
});

void test('the shore brightens its props, so stone keeps a readable side in the storm', (): void => {
  assert.ok((SHORE_PROPS.dressing.gain ?? 1) > 1);
});
