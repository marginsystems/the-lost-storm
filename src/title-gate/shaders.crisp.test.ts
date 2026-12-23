import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as stone from './shaders.ts';

const PAINTED: readonly string[] = ['u_plate', 'u_doors', 'u_bars'];
const DRAWN: string = [stone.PLATE_FRAGMENT, stone.POST_FRAGMENT, stone.LEAF_FRAGMENT, stone.BAR_FRAGMENT].join('\n');
const CLOSED: string = [stone.PLATE_VERTEX, stone.POST_VERTEX, stone.LEAF_VERTEX, stone.BAR_VERTEX].join('\n');

function readsOf(source: string, picture: string): readonly string[] {
  return source.split('\n').filter((line: string): boolean => line.includes(`texture(${picture},`));
}

void test('the painted stone, doors and bars are read a little sharper, so the live gate is as crisp as the still it replaces', (): void => {
  const sharper: string = `, ${stone.GATE_LIGHT.crisp.toFixed(2)})`;
  for (const picture of PAINTED) {
    const reads: readonly string[] = readsOf(DRAWN, picture);
    assert.ok(reads.length > 0, picture);
    for (const line of reads) assert.ok(line.includes(sharper), line);
    assert.deepEqual(readsOf(CLOSED, picture), [], `${picture} in a vertex shader cannot be read sharper`);
  }
});
