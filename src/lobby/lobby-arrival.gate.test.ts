import assert from 'node:assert/strict';
import { test } from 'node:test';
import { arrivalLight, arrivingFraming } from './lobby-arrival.ts';
import { LOBBY_FRAMING } from './lobby-stage.ts';

void test('the camera moves forward while the hero is still framed by the arch', (): void => {
  const { wide, tall } = LOBBY_FRAMING;
  const first = arrivingFraming(wide, 0);
  const lit = arrivingFraming(wide, 0.25);
  const clearing = arrivingFraming(wide, 0.5);
  assert.equal(lit.across, first.across);
  assert.ok(lit.zoom > first.zoom && clearing.zoom > lit.zoom);
  assert.ok(clearing.across > first.across && clearing.across < wide.across);
  assert.ok(arrivingFraming(tall, 0.25).down > 0);
  assert.ok(arrivalLight(0) > arrivalLight(0.25) && arrivalLight(0.25) > arrivalLight(0.5));
  assert.equal(arrivalLight(1), 0);
});
