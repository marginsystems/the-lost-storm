import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hideoutFxFrame, readHideoutFxFrame, readHideoutFxPayload } from './fx-protocol.ts';
import type { HideoutFxPayload } from './fx-protocol.ts';

void test('hideoutFxFrame rounds coordinates and readHideoutFxFrame parses all twelve payload kinds', (): void => {
  const samples: readonly HideoutFxPayload[] = [
    { kind: 'skill_start', skill: 'cleave', anim: 'attack_b', x: 10.126, z: 12.254, dirX: 1, dirZ: 0, windup: 0.254, recovery: 0.306 },
    { kind: 'skill_impact', skill: 'thunderclap', x: 11, z: 12, dirX: 0, dirZ: 1, echo: true, areaScale: 1.5 },
    { kind: 'action_end', reason: 'travel', skill: 'ember_swift' },
    { kind: 'blink', skill: 'mist_step', fromX: 10, fromZ: 10, toX: 16, toZ: 10, facing: 1.2 },
    { kind: 'beam', skill: 'living_wire', fromX: 10, fromZ: 10, toX: 18, toZ: 12 },
    { kind: 'chain', skill: 'forkline', fromX: 10, fromZ: 10, toX: 16, toZ: 14 },
    { kind: 'projectile', skill: 'storm_bolt', fromX: 10, fromZ: 10, dirX: 1, dirZ: 0, range: 19, speed: 27, echo: true },
    { kind: 'area', skill: 'fire_burst', x: 12, z: 12, dirX: 0, dirZ: 1, reach: 0, duration: 1.3, radiusScale: 1.2 },
    { kind: 'summon', skill: 'echo_company', lifetime: 19.5, slot: 3, x: 10, z: 12 },
    { kind: 'summon', skill: 'echo_company', x: 10, z: 12 },
    { kind: 'flask', resource: 'life', x: 10, z: 12 },
    { kind: 'level_up', x: 10, z: 12 },
    { kind: 'portal', x: 14, z: 18 },
  ];
  for (const sample of samples) {
    const encoded: unknown = JSON.parse(hideoutFxFrame(sample, 1234.6));
    assert.ok(typeof encoded === 'object' && encoded !== null && !Array.isArray(encoded));
    const record: Record<string, unknown> = Object.fromEntries(Object.entries(encoded));
    assert.equal(record['type'], 'hideout_fx');
    assert.equal(record['t'], 1235);
    const frame = readHideoutFxFrame({ type: 'hideout_fx', from: 'p1', at: 5000, fx: record['fx'] });
    assert.ok(frame !== null);
    assert.equal(frame.from, 'p1');
    assert.equal(frame.at, 5000);
    assert.equal(frame.fx.kind, sample.kind);
  }
  const first: HideoutFxPayload | undefined = samples[0];
  assert.ok(first !== undefined);
  const rounded: unknown = JSON.parse(hideoutFxFrame(first));
  assert.ok(typeof rounded === 'object' && rounded !== null && !Array.isArray(rounded));
  assert.deepEqual(Object.fromEntries(Object.entries(rounded))['fx'], { kind: 'skill_start', skill: 'cleave', anim: 'attack_b', x: 10.13, z: 12.25, dirX: 1, dirZ: 0, windup: 0.25, recovery: 0.31 });
});

void test('readHideoutFxFrame and readHideoutFxPayload reject malformed frames', (): void => {
  assert.equal(readHideoutFxFrame({ type: 'moves', from: 'p1', at: 1, fx: { kind: 'level_up', x: 1, z: 1 } }), null);
  assert.equal(readHideoutFxFrame({ type: 'hideout_fx', from: '', at: 1, fx: { kind: 'level_up', x: 1, z: 1 } }), null);
  assert.equal(readHideoutFxFrame({ type: 'hideout_fx', from: 'p1', at: -5, fx: { kind: 'level_up', x: 1, z: 1 } }), null);
  assert.equal(readHideoutFxFrame({ type: 'hideout_fx', from: 'p1', at: 1.5, fx: { kind: 'level_up', x: 1, z: 1 } }), null);
  for (const bad of [
    null,
    {},
    { kind: 'nope' },
    { kind: 'skill_start', skill: '', x: 0, z: 0, dirX: 1, dirZ: 0, windup: 0.1, recovery: 0.1 },
    { kind: 'action_end', reason: 'done' },
    { kind: 'projectile', skill: 'storm_bolt', fromX: 0, fromZ: 0, dirX: 1, dirZ: 0, range: 0, speed: 20 },
    { kind: 'area', skill: 'fire_burst', x: 0, z: 0, dirX: 1, dirZ: 0, reach: 0, duration: 0 },
    { kind: 'flask', resource: 'gold', x: 0, z: 0 },
  ]) {
    assert.equal(readHideoutFxPayload(bad), null);
  }
});

void test('hideoutFxFrame clamps over-limit projectile and area values so receivers keep the frame', (): void => {
  const overShot: unknown = JSON.parse(hideoutFxFrame({ kind: 'projectile', skill: 'storm_bolt', fromX: 10, fromZ: 10, dirX: 1, dirZ: 0, range: 99, speed: 250 }));
  assert.ok(typeof overShot === 'object' && overShot !== null && !Array.isArray(overShot));
  const parsedShot = readHideoutFxPayload(Object.fromEntries(Object.entries(overShot))['fx']);
  assert.ok(parsedShot !== null && parsedShot.kind === 'projectile');
  assert.equal(parsedShot.range, 60);
  assert.equal(parsedShot.speed, 120);

  const overArea: unknown = JSON.parse(hideoutFxFrame({ kind: 'area', skill: 'fire_burst', x: 10, z: 10, dirX: 1, dirZ: 0, reach: 80, duration: 99, radiusScale: 5 }));
  assert.ok(typeof overArea === 'object' && overArea !== null && !Array.isArray(overArea));
  const parsedArea = readHideoutFxPayload(Object.fromEntries(Object.entries(overArea))['fx']);
  assert.ok(parsedArea !== null && parsedArea.kind === 'area');
  assert.equal(parsedArea.reach, 40);
  assert.equal(parsedArea.duration, 60);
  assert.equal(parsedArea.radiusScale, 3);
});
