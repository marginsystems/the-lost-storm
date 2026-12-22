import { test } from 'node:test';
import { assertUnnoticed } from '../../test/unnoticed-support.ts';

void test('no pack, and no boss while its fight is on, notices the hero at a zone start, an arrival point, a checkpoint or a waypoint, in the second share of the zones and their quest stages', (): void => {
  assertUnnoticed(2);
});
