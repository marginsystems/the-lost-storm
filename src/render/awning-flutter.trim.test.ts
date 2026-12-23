import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AwningWind } from '../../sim/content/zone-types.ts';
import { hangsInWind } from './awning-flutter.ts';

const HEM: AwningWind = { form: 'awning', material: 'cloth', edgeZ: 0.4, pinY: 3.3, hemDepth: 2.2 };

void test('the border sewn on a cloth moves with it, and the rod it hangs from does not', (): void => {
  assert.ok(hangsInWind('cloth', HEM));
  assert.ok(hangsInWind('cloth_trim', HEM));
  assert.ok(!hangsInWind('iron', HEM));
  assert.ok(!hangsInWind('clothes', HEM));
});
