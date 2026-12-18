import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PLACE_LABEL, placeLabelId } from './place-label.ts';

void test('hovering the way home lights its own label', (): void => {
  assert.equal(placeLabelId({ type: 'portal' }), PLACE_LABEL.portalId);
  assert.equal(placeLabelId({ type: 'waypoint' }), PLACE_LABEL.waypointId);
  assert.equal(placeLabelId({ type: 'exit', exit: 'down' }), 'down');
  assert.equal(placeLabelId({ type: 'checkpoint', checkpoint: 'a' }), null);
  assert.equal(placeLabelId(null), null);
});
