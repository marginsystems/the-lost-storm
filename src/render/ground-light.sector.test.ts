import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GROUND_LIGHT_FRAGMENT } from './ground-light.ts';

void test('sweeps reject only the fully faded sector before noise and preserve lanes and clock marks', (): void => {
  const body: string = GROUND_LIGHT_FRAGMENT.slice(GROUND_LIGHT_FRAGMENT.lastIndexOf('void main()'));
  const gate: number = body.indexOf('#ifndef HOUR_MARKS\n  if (uLane == 0.0 && sector == 0.0) discard;\n#endif');
  assert.ok(gate > 0 && gate < body.indexOf('groundFbm('));
  assert.match(body.slice(0, gate), /float sector = uArc >= 6\.28 \? 1\.0 : soft\(.+\) \* ends;/);
  assert.match(body, /roundFill \* sector/);
  assert.match(body, /roundBand \* sector/);
});
