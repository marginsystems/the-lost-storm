import { test } from 'node:test';
import { assertNoGaps } from '../../test/gap-support.ts';

void test('no zone has a lane narrower than the hero can comfortably pass, a sliver he cannot enter, a sealed pocket, a collider no model accounts for or a prop perched up on a ledge above the floor around it, in the second share of the zones', (): void => {
  assertNoGaps(2);
});
