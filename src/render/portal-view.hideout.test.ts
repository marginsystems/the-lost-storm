import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PerspectiveCamera, Vector2 } from 'three';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, ZoneDef } from '../../sim/content/types.ts';
import { distance } from '../../sim/math.ts';
import type { Vec2 } from '../../sim/math.ts';
import { homeSpot, PORTAL } from '../../sim/world/portal.ts';
import { must, zoneOf } from '../../test/support.ts';
import { CAMERA, createIsoCamera } from './iso-camera.ts';
import { PORTAL_VIEW } from './portal-view.ts';
import { liftAt } from './terrain-lift.ts';

const CONTENT: Content = loadContent();
const TOWN: ZoneDef = zoneOf(CONTENT, CONTENT.world.town);
const PORTAL_AT: Vec2 = homeSpot(TOWN);
const LANDING: Vec2 = { x: PORTAL_AT.x, z: PORTAL_AT.z + PORTAL.arriveOffset };
const STATIONS: readonly string[] = ['warden_auctioneer', 'warden_trader', 'warden_porter', 'warden_appraiser', 'warden_guide'];

void test('the return landing and market each have a clear approach', (): void => {
  const places: readonly Vec2[] = [
    PORTAL_AT,
    must(TOWN.waypoint, 'waypoint'),
    must(TOWN.props.find((prop): boolean => prop.prop === 'stash_chest'), 'stash'),
    ...STATIONS.map((id: string): Vec2 => must(TOWN.npcs.find((npc): boolean => npc.npc === id), id)),
  ];
  for (const [index, place] of places.entries()) {
    for (const other of places.slice(index + 1)) assert.ok(distance(place, other) >= 5, JSON.stringify([place, other]));
  }
});

void test('the portal silhouette stays off the Wardens from the landing, camp and market', (): void => {
  const width: number = 1600;
  const height: number = 900;
  const camera = new PerspectiveCamera(CAMERA.fov, width / height, 0.1, 100);
  const view = createIsoCamera(camera, { width, height }, (): boolean => true);
  const project = (point: Vec2, up: number): Vector2 => {
    const projected = new Vector2();
    view.project(point.x, liftAt(TOWN, point.x, point.z) + up, point.z, projected);
    return projected;
  };
  for (const focus of [LANDING, TOWN.playerStart, must(TOWN.waypoint, 'waypoint'), { x: 21, z: 20 }]) {
    view.snap(focus.x, focus.z);
    camera.updateMatrixWorld();
    const base = project(PORTAL_AT, 0);
    const top = project(PORTAL_AT, PORTAL_VIEW.paneHeight);
    const edge: number = (PORTAL_VIEW.paneWidth * 0.5 + 0.5) / Math.SQRT2;
    const side = project({ x: PORTAL_AT.x + edge, z: PORTAL_AT.z - edge }, PORTAL_VIEW.paneHeight);
    for (const npc of TOWN.npcs) {
      const feet = project(npc, 0);
      const head = project(npc, 2);
      assert.ok(feet.y < top.y || head.y > base.y || Math.abs(head.x - top.x) > Math.abs(side.x - top.x), npc.npc);
    }
  }
});
