import assert from 'node:assert/strict';
import { test } from 'node:test';
import { must, worldIn } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { MomentDef } from '../content/moment-types.ts';
import type { Content, ZoneDef } from '../content/types.ts';
import type { Vec2 } from '../math.ts';
import type { Blocker } from '../nav/grid.ts';
import { blockerGap } from '../nav/grid.ts';
import { clearOfTallProps, inSight, MOMENT_GROUND, momentFootprint, tallBlockers, tallBlockersNear } from './moment-ground.ts';
import type { World } from './types.ts';

const SPOTS = { count: 60, around: 12 } as const;

const content: Content = loadContent();
const zones: readonly ZoneDef[] = [...content.zones.values()].filter((zone: ZoneDef): boolean => zone.moments !== null);

function spotsIn(world: World): Vec2[] {
  return Array.from({ length: SPOTS.count }, (): Vec2 => {
    const prop = must(world.zone.props[world.rng.int(0, world.zone.props.length - 1)], 'a prop');
    return {
      x: prop.x + world.shift.x + world.rng.range(-SPOTS.around, SPOTS.around),
      z: prop.z + world.shift.z + world.rng.range(-SPOTS.around, SPOTS.around),
    };
  });
}

function seenPastAll(tall: readonly Blocker[], from: Vec2, to: Vec2): boolean {
  const span: number = Math.hypot(to.x - from.x, to.z - from.z);
  for (let along: number = MOMENT_GROUND.sightFrom; along < span + MOMENT_GROUND.sightStep; along += MOMENT_GROUND.sightStep) {
    const share: number = Math.min(1, along / span);
    const x: number = from.x + (to.x - from.x) * share;
    const z: number = from.z + (to.z - from.z) * share;
    if (tall.some((blocker: Blocker): boolean => blockerGap(blocker, x, z) < MOMENT_GROUND.sightMargin)) return false;
  }
  return true;
}

void test('looking only at nearby tall props gives the same room and the same sight as looking at every one', (): void => {
  const answers: Set<string> = new Set<string>();
  for (const zone of zones) {
    const world: World = worldIn(content, zone.id, 7);
    if (world.zone.props.length === 0) continue;
    const tall: Blocker[] = tallBlockers(world);
    const spots: Vec2[] = spotsIn(world);
    for (const [at, pos] of spots.entries()) {
      const from: Vec2 = must(spots[(at + 1) % spots.length], 'a spot');
      const seen: boolean = seenPastAll(tall, from, pos);
      assert.equal(inSight(world, from, pos), seen, `${zone.id} sight ${at}`);
      answers.add(`sight ${seen}`);
      for (const def of content.moments.defs.values()) {
        const reach: number = momentFootprint(world, def satisfies MomentDef);
        const room: boolean = tall.every((blocker: Blocker): boolean => blockerGap(blocker, pos.x, pos.z) >= reach);
        assert.equal(clearOfTallProps(world, def, pos), room, `${zone.id} room ${at} ${def.id}`);
        answers.add(`room ${room}`);
      }
    }
  }
  assert.equal(answers.size, 4);
});

void test('a spot away from the props has fewer of them to look at', (): void => {
  const world: World = worldIn(content, 'hall_of_time', 7);
  const near: Blocker[] = tallBlockersNear(world, world.player.pos, world.player.pos, MOMENT_GROUND.sightMargin);
  assert.ok(near.length < tallBlockers(world).length);
});
