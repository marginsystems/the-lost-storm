import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content, PropDef, ZoneDef, ZoneProp, ZoneScatter } from '../../sim/content/types.ts';
import { sizedProp } from '../../sim/nav/barrier.ts';
import { cliffRocks } from '../../sim/nav/cliff-rocks.ts';
import type { CliffRock } from '../../sim/nav/cliff-rocks.ts';
import type { Blocker } from '../../sim/nav/grid.ts';
import { blockerGap, propBlockers } from '../../sim/nav/grid.ts';
import { must } from '../../test/support.ts';
import type { ScatterStone } from './zone-scatter.ts';
import { scatterStones, ZONE_SCATTER } from './zone-scatter.ts';

const content: Content = loadContent();
const ROUNDING: number = 1e-9;
const ZONES: readonly string[] = ['hall_of_time', 'lava_depths', 'still_reach_2'];

function propOf(id: string): PropDef {
  return must(content.props.get(id), id);
}

function solids(zone: ZoneDef): Blocker[] {
  const props: Blocker[] = zone.props.flatMap((placed: ZoneProp): Blocker[] => propBlockers(propOf(placed.prop), placed.x, placed.z, placed.rotationDegrees));
  const rocks: Blocker[] = cliffRocks(zone, content.props).flatMap((rock: CliffRock): Blocker[] => propBlockers(sizedProp(propOf(rock.prop), rock.size), rock.x, rock.z, rock.rotationDegrees));
  return [...props, ...rocks];
}

function roomOf(rule: ZoneScatter): number {
  let room: number = 0;
  switch (rule.type) {
    case 'open':
      room = rule.clear;
      break;
    case 'around':
      room = -ZONE_SCATTER.tuck * 2;
      break;
    case 'cliff':
      break;
  }
  return room;
}

function stonesOf(zone: ZoneDef, index: number): ScatterStone[] {
  const before: number = scatterStones(content, { ...zone, scatter: zone.scatter.slice(0, index) }).length;
  return scatterStones(content, { ...zone, scatter: zone.scatter.slice(0, index + 1) }).slice(before);
}

void test('each stone keeps the room its rule asks for from every solid prop and rock', (): void => {
  const kinds: Set<string> = new Set<string>();
  for (const id of ZONES) {
    const zone: ZoneDef = must(content.zones.get(id), id);
    const blockers: readonly Blocker[] = solids(zone);
    for (const [index, rule] of zone.scatter.entries()) {
      const room: number = roomOf(rule) - ROUNDING;
      for (const stone of stonesOf(zone, index)) {
        kinds.add(rule.type);
        const hit: Blocker | undefined = blockers.find((blocker: Blocker): boolean => blockerGap(blocker, stone.x, stone.z) < room);
        assert.equal(hit, undefined, `${zone.id}: ${stone.prop} at ${stone.x}, ${stone.z}`);
      }
    }
  }
  assert.deepEqual([...kinds].toSorted(), ['around', 'cliff', 'open']);
});
