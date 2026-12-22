import assert from 'node:assert/strict';
import { loadContent } from '../sim/content/content.ts';
import type { Content } from '../sim/content/types.ts';
import type { GapFinding, GapKind } from '../sim/world/zone-gaps.ts';
import { zoneGaps } from '../sim/world/zone-gaps.ts';
import { shareOf } from './share-support.ts';

const content: Content = loadContent();

const GAP_PARTS: number = 3;

interface KnownGap {
  readonly zone: string;
  readonly kind: GapKind;
  readonly x: number;
  readonly z: number;
  readonly name: string;
}

const NEAR: number = 1.5;

const KNOWN: readonly KnownGap[] = [
  { zone: 'hall_of_time', kind: 'pinch', x: 1, z: 2.4, name: 'sliver at the south-west corner' },
  { zone: 'hall_of_time', kind: 'pinch', x: 47.8, z: 5.1, name: 'sliver at the south-east barrier' },
  { zone: 'hall_of_time', kind: 'narrow', x: 36.6, z: 9.3, name: 'lane by the south-east barrier' },
  { zone: 'keepers_gate', kind: 'pinch', x: 16.9, z: 42.5, name: 'sliver at the north barrier' },
  { zone: 'keepers_gate', kind: 'pinch', x: 10.5, z: 42.9, name: 'second sliver at the north barrier' },
  { zone: 'keepers_gate', kind: 'narrow', x: 35.6, z: 30.8, name: 'lane by the east barrier' },
  { zone: 'under_hall', kind: 'perched', x: 80.9, z: 128.9, name: 'shards that seal the rim sliver above the stair to the under_t9 checkpoint' },
];

function known(zone: string, found: GapFinding): boolean {
  return KNOWN.some((gap: KnownGap): boolean => gap.zone === zone && gap.kind === found.kind && Math.hypot(gap.x - found.x, gap.z - found.z) <= NEAR);
}

export function describe(found: GapFinding): string {
  return `${found.kind}${found.prop === null ? '' : ` ${found.prop}`} at ${String(found.x)}, ${String(found.z)} (${String(found.length)} m long, ${String(found.area)} m²)`;
}

export function assertNoGaps(part: 1 | 2 | 3): void {
  for (const zone of shareOf(content.zones.values(), part, GAP_PARTS)) {
    const unexpected: string[] = zoneGaps(content, zone.id).filter((found: GapFinding): boolean => !known(zone.id, found)).map(describe);
    assert.deepEqual(unexpected, [], `${zone.id} has gaps that read wrong`);
  }
}
