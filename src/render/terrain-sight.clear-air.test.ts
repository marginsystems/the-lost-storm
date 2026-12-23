import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { ZoneDef } from '../../sim/content/types.ts';
import { floorAt } from '../../sim/nav/terrain.ts';
import { groundField } from './ground-terrain.ts';
import { liftAt } from './terrain-lift.ts';
import type { CrossingCut, Point3, TerrainSight } from './terrain-sight.ts';
import { cameraEye, createTerrainSight, drawsTerrain, TERRAIN_SIGHT } from './terrain-sight.ts';

const LOOK = { stride: 7.3, zones: ['under_hall', 'lava_depths', 'ledger_hall'], lifts: [-40, 0.15, 1.3, 30], gap: { stride: 3.1, reach: 24, high: 9, low: -6 } } as const;

function marched(sight: TerrainSight, eye: Point3, target: Point3, cut: CrossingCut | null): boolean {
  const length: number = Math.hypot(target.x - eye.x, target.y - eye.y, target.z - eye.z);
  const steps: number = Math.floor((length - TERRAIN_SIGHT.nearTarget) / TERRAIN_SIGHT.march);
  let above: boolean | null = null;
  for (let step: number = 0; step <= steps; step += 1) {
    const t: number = (step * TERRAIN_SIGHT.march) / length;
    const at: Point3 = { x: eye.x + (target.x - eye.x) * t, y: eye.y + (target.y - eye.y) * t, z: eye.z + (target.z - eye.z) * t };
    const ground: number | null = sight.drawnHeight(at.x, at.z);
    const now: boolean | null = ground === null ? null : at.y > ground;
    if (above === true && now === false && (cut === null || !cut(at.x, at.y, at.z))) return true;
    above = now;
  }
  return false;
}

void test('a sight line answers as one marched through every step from the eye, over clear air, into rock, upward and with a cut', (): void => {
  const content = loadContent();
  const answers: Set<boolean> = new Set<boolean>();
  const drawn: ZoneDef[] = LOOK.zones.flatMap((id: string): ZoneDef[] => {
    const zone: ZoneDef | undefined = content.zones.get(id);
    return zone !== undefined && drawsTerrain(zone) ? [zone] : [];
  });
  assert.equal(drawn.length, LOOK.zones.length);
  assert.ok(drawn.some((zone: ZoneDef): boolean => groundField(zone).left > 0 && groundField(zone).top > 0));
  for (const zone of drawn) {
    const sight: TerrainSight | null = createTerrainSight(zone);
    assert.ok(sight !== null);
    for (let z: number = LOOK.stride; z < zone.tiles.length * zone.cellSize; z += LOOK.stride) {
      for (let x: number = LOOK.stride; x < (zone.tiles[0]?.length ?? 0) * zone.cellSize; x += LOOK.stride) {
        if (!floorAt(zone, x, z)) continue;
        const eye: Point3 = cameraEye(zone, x, z);
        const cut: CrossingCut = (_x: number, y: number): boolean => y > liftAt(zone, x, z) + 1;
        for (const lift of LOOK.lifts) {
          const target: Point3 = { x, y: liftAt(zone, x, z) + lift, z };
          for (const opened of [null, cut]) {
            for (const [from, to] of [[eye, target], [target, eye]] as const) {
              const blocked: boolean = marched(sight, from, to, opened);
              answers.add(blocked);
              assert.equal(sight.blocks(from, to, opened), blocked, `${zone.id} at ${x}, ${z}, ${lift} m up`);
            }
          }
        }
      }
    }
  }
  assert.equal(answers.size, 2);
});

function comesDownAfterGap(sight: TerrainSight, eye: Point3, target: Point3): boolean {
  const length: number = Math.hypot(target.x - eye.x, target.y - eye.y, target.z - eye.z);
  let before: boolean | null = null;
  let gap: boolean = false;
  for (let step: number = 0; step * TERRAIN_SIGHT.march <= length - TERRAIN_SIGHT.nearTarget; step += 1) {
    const t: number = (step * TERRAIN_SIGHT.march) / length;
    const ground: number | null = sight.drawnHeight(eye.x + (target.x - eye.x) * t, eye.z + (target.z - eye.z) * t);
    const now: boolean | null = ground === null ? null : eye.y + (target.y - eye.y) * t > ground;
    if (gap && before === null && now === false) return true;
    if (before === true && now === null) gap = true;
    before = now;
  }
  return false;
}

void test('a sight line that passes over undrawn ground and comes out below the drawn ground answers as one marched through every step', (): void => {
  const content = loadContent();
  let crossings: number = 0;
  for (const id of LOOK.zones) {
    const zone: ZoneDef | undefined = content.zones.get(id);
    const sight: TerrainSight | null = zone === undefined ? null : createTerrainSight(zone);
    assert.ok(zone !== undefined && sight !== null);
    for (let z: number = LOOK.gap.stride; z < zone.tiles.length * zone.cellSize; z += LOOK.gap.stride) {
      for (let x: number = LOOK.gap.stride; x < (zone.tiles[0]?.length ?? 0) * zone.cellSize; x += LOOK.gap.stride) {
        for (const [across, down] of [[LOOK.gap.reach, 0], [0, LOOK.gap.reach], [-LOOK.gap.reach, LOOK.gap.reach]] as const) {
          const eye: Point3 = { x, y: LOOK.gap.high, z };
          const target: Point3 = { x: x + across, y: LOOK.gap.low, z: z + down };
          if (!comesDownAfterGap(sight, eye, target)) continue;
          crossings += 1;
          assert.equal(sight.blocks(eye, target, null), marched(sight, eye, target, null), `${id} from ${x}, ${z} by ${across}, ${down}`);
        }
      }
    }
  }
  assert.ok(crossings > 0);
});
