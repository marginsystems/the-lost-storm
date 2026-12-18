import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn } from '../../test/support.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { Place } from '../../sim/content/markers.ts';
import { placeKey, samePlace, wayHomePlace } from '../../sim/content/markers.ts';
import type { Content } from '../../sim/content/types.ts';
import { isWayHome, portalEndHere } from '../../sim/world/portal.ts';
import type { PortalEnd } from '../../sim/world/portal-types.ts';
import type { World } from '../../sim/world/types.ts';
import { enterZone, townZone } from '../../sim/world/zones.ts';
import { placeState, viewState } from './place-markers.ts';

const content: Content = loadContent();

function withWay(way: 'scroll' | 'boss'): World {
  const world: World = worldIn(content, 'keepers_gate', 3);
  world.portal = { way, zone: world.zone.id, pos: { x: 4, z: 5 }, respawn: { type: 'start' }, reach: 1.6, kept: null };
  return world;
}

void test('the way home is a solid arch of its own role, lit and veiled, never a pool of ground light', (): void => {
  const place: Place = must(wayHomePlace(content, { x: 4, z: 5 }), 'way home place');
  assert.equal(place.kind.id, content.markers.roles.home);
  assert.match(place.kind.model, /\.glb$/);
  assert.ok(place.kind.light.intensity > 0);
  assert.notEqual(place.kind.veil, null);
  assert.equal(placeKey(place.ref), 'portal');
  assert.ok(samePlace(place.ref, { type: 'portal' }));
});

void test('the way home stands only for a boss way, where it opened, and glows while the hero walks to it', (): void => {
  const place: Place = must(wayHomePlace(content, { x: 4, z: 5 }), 'way home place');
  assert.equal(viewState(withWay('scroll'), place).shown, false);
  const world: World = withWay('boss');
  assert.deepEqual(viewState(world, place), { shown: true, open: true, awake: true, busy: false });
  world.player.intent = { type: 'portal' };
  assert.equal(placeState(world, { type: 'portal' }).busy, true);
  const elsewhere: Place = must(wayHomePlace(content, { x: 9, z: 5 }), 'old way home');
  assert.equal(viewState(world, elsewhere).shown, false);
  world.portal = null;
  assert.equal(viewState(world, place).shown, false);
});

void test('the Hideout end of a boss way is the plain portal, not a second arch', (): void => {
  const world: World = withWay('boss');
  enterZone(world, townZone(content), { type: 'start' });
  assert.notEqual(world.portal, null);
  const end: PortalEnd = must(portalEndHere(world), 'Hideout end');
  assert.equal(end.kind, 'home');
  assert.equal(isWayHome(end), false);
  const place: Place = must(wayHomePlace(content, end.pos), 'way home place');
  assert.equal(viewState(world, place).shown, false);
});
