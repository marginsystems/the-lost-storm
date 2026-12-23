import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must } from '../../test/support.ts';
import { loadContent } from './content.ts';
import type { PropDef } from './prop-types.ts';
import type { Content } from './types.ts';

const CONTENT: Content = loadContent();
const CUT: readonly string[] = ['shore_arch_broken', 'shore_arch_broken_rim', 'shore_steps'];
const STONE: string = 'textures/cut_stone_color.webp';

void test('stone the shore has cut into blocks wears plain stone in two shades, so no printed joint crosses a real one', (): void => {
  for (const id of CUT) {
    const prop: PropDef = must(CONTENT.props.get(id), id);
    const [light, dark]: readonly [string, string] = [must(prop.surfaces['Main'], id), must(prop.surfaces['Highlights'], id)];
    assert.notEqual(light, dark);
    for (const surface of [light, dark]) assert.equal(must(CONTENT.surfaces.get(surface), surface).color, STONE, id);
  }
});
