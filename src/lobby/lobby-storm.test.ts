import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { MeshBasicMaterial } from 'three';
import { AdditiveBlending, Raycaster, Texture, Vector3 } from 'three';
import { must } from '../../test/support.ts';
import { LOBBY_SETS } from './lobby-sets.ts';
import type { StormRing } from './lobby-sets.ts';
import { LOBBY_STAGE } from './lobby-stage.ts';
import { cloudSheet, createLobbyStorm, riftShare } from './lobby-storm.ts';
import type { LobbyStorm, StormSheet } from './lobby-storm.ts';

const RING: StormRing = must(must(LOBBY_SETS.sets.get(LOBBY_SETS.chosen), 'the chosen set').storm, 'its storm');

function coverAt(sheet: StormSheet, degrees: number, up: number): number {
  let best: number = 0;
  for (let index: number = 0; index < sheet.positions.length / 3; index += 1) {
    const x: number = sheet.positions[index * 3] ?? 0;
    const y: number = sheet.positions[index * 3 + 1] ?? 0;
    const z: number = sheet.positions[index * 3 + 2] ?? 0;
    const at: number = (Math.atan2(x, -z) * 180) / Math.PI;
    const away: number = Math.abs(((at - degrees + 540) % 360) - 180);
    if (away < 4 && Math.abs(y - RING.lift - up * RING.height) < 0.01) best = Math.max(best, sheet.colors[index * 4 + 3] ?? 0);
  }
  return best;
}

void test('the storm closes all the way round the hero, with no gap between two clouds', (): void => {
  const sheet: StormSheet = cloudSheet(RING, 'left', RING.radius);
  for (let degrees: number = 0; degrees < 360; degrees += 3) assert.ok(coverAt(sheet, degrees, 0.5) > 0.4, String(degrees));
});

void test('the lit edge of each cloud hangs over the horizon, and the ring stays inside what the camera can see', (): void => {
  for (const side of ['left', 'right'] as const) {
    const sheet: StormSheet = cloudSheet(RING, side, RING.radius);
    assert.equal(sheet.uvs[0], side === 'left' ? 1 : 0);
    assert.equal(sheet.colors[3], 0);
  }
  assert.ok(Math.hypot(RING.radius + LOBBY_STAGE.cameraDistance, 0) < LOBBY_STAGE.far);
});

void test('the hero sees every layer of the storm wherever the camera turns', (): void => {
  const storm: LobbyStorm = createLobbyStorm(RING, [new Texture(), new Texture()]);
  storm.root.updateMatrixWorld(true);
  const eye: Vector3 = new Vector3(0, 1, 0);
  for (let degrees: number = 1; degrees < 360; degrees += 45) {
    const angle: number = (degrees * Math.PI) / 180;
    const aim: Vector3 = new Vector3(Math.sin(angle) * RING.radius, RING.lift + RING.height * 0.3 - eye.y, -Math.cos(angle) * RING.radius).normalize();
    const seen: ReadonlySet<number> = new Set(new Raycaster(eye, aim).intersectObjects(storm.root.children).map((hit): number => storm.root.children.indexOf(hit.object)));
    assert.equal(seen.size, storm.root.children.length, String(degrees));
  }
});

void test('the light behind the storm is strongest at its rifts and never goes out', (): void => {
  const rift: number = must(RING.rifts[0], 'a rift');
  assert.equal(riftShare(rift, RING.rifts), 1);
  assert.equal(riftShare(rift + 360, RING.rifts), 1);
  for (let degrees: number = 0; degrees < 360; degrees += 5) assert.ok(riftShare(degrees, RING.rifts) > 0.2);
});

void test('the two layers drift apart slowly, stand still for reduced motion, and lightning lights them', (): void => {
  const storm: LobbyStorm = createLobbyStorm(RING, [new Texture(), new Texture()]);
  const turns = (): readonly number[] => storm.root.children.map((layer): number => layer.rotation.y);
  storm.step(10, true);
  assert.deepEqual(turns(), [0, 0, 0]);
  storm.step(10, false);
  const [glow, far, near] = turns();
  assert.equal(glow, 0);
  assert.ok((far ?? 0) > 0 && (near ?? 0) < 0 && Math.abs(far ?? 1) < 0.1);
  const cloud: MeshBasicMaterial = must(storm.materials[1], 'the far cloud');
  const quiet: number = cloud.color.r;
  storm.flash(1);
  assert.ok(cloud.color.r > quiet * 2);
  storm.flash(0);
  assert.ok(Math.abs(cloud.color.r - quiet) < 1e-9);
  assert.equal(must(storm.materials[0], 'the glow').blending, AdditiveBlending);
});

void test('a weak graphics card draws one cloud layer and the glow, and gets the second back the moment it is wanted', (): void => {
  const storm: LobbyStorm = createLobbyStorm(RING, [new Texture(), new Texture()]);
  const drawn = (): readonly boolean[] => storm.root.children.map((layer): boolean => layer.visible);
  storm.thin(true);
  assert.deepEqual(drawn(), [true, true, false]);
  storm.thin(false);
  assert.deepEqual(drawn(), [true, true, true]);
});
