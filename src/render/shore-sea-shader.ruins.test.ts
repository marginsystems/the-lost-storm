import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RUIN_TIDE } from './ruin-tide.ts';
import { shoreSeaParts } from './shore-sea-shader.ts';

void test('the sea looks for ruins only while some stand in it', (): void => {
  const { head, surface } = shoreSeaParts();
  assert.ok(head.includes(`uRuinAt[ ${RUIN_TIDE.most} ]`));
  const guard: number = surface.indexOf('if ( uRuinShown > 0.0 && sea > 0.0 )');
  assert.ok(guard > 0);
  assert.ok(surface.indexOf('uRuinAt[ i ]') > guard);
  assert.ok(surface.indexOf('float seaCollar') > surface.lastIndexOf('uRuinShown'));
  assert.ok(surface.indexOf('float seaRound') < guard);
});
