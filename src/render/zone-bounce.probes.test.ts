import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { ZoneDef } from '../../sim/content/types.ts';
import type { BounceVolumeData } from '../three-kit/bounce-light/types.ts';
import { createZoneBounce, ZONE_BOUNCE_UNIFORMS } from './zone-bounce.ts';
import { ZONE_LIGHT_BAKES } from './zone-light-bake.ts';
import { readZoneProbes, zoneProbePath, ZONE_PROBES } from './zone-probes.ts';

const content = loadContent();

function town(): ZoneDef {
  const zone = content.zones.get(content.world.town);
  assert.ok(zone);
  return zone;
}

function sampleFile(zone: ZoneDef): Uint8Array {
  const stamp = ZONE_LIGHT_BAKES.zones[zone.id]?.probes;
  assert.ok(stamp !== undefined);
  const span: number = Math.max(zone.tiles.length, zone.tiles[0]?.length ?? 0) * zone.cellSize;
  const side: number = 1 + Math.ceil(span / ZONE_PROBES.spacing);
  const bytes: number = side * side * ZONE_PROBES.heights.length * ZONE_PROBES.bytesPerTexel;
  const data: Uint8Array = new Uint8Array(ZONE_PROBES.stampBytes + ZONE_PROBES.scaleBytes + 2 * bytes).fill(128);
  data.set(new TextEncoder().encode(stamp));
  new DataView(data.buffer).setFloat32(ZONE_PROBES.stampBytes, 3.5, true);
  return data;
}

void test('the town installs its Cycles volume in place of the computed bounce', async (): Promise<void> => {
  const zone = town();
  const paths: string[] = [];
  const bounce = createZoneBounce(content, zone, {
    useWorker: false,
    loadProbes(path: string): Promise<Uint8Array> {
      paths.push(path);
      return Promise.resolve(sampleFile(zone));
    },
  });
  try {
    const stats = await bounce.ready;
    assert.deepEqual(paths, [zoneProbePath(zone.id)]);
    assert.equal(stats?.pageCount, 1);
    assert.equal(ZONE_BOUNCE_UNIFORMS.uBounceParams.value.y, 3.5);
    assert.deepEqual(ZONE_BOUNCE_UNIFORMS.uBounceHeights.value.toArray(), ZONE_PROBES.heights);
  } finally {
    bounce.dispose();
  }
});

void test('wrong, truncated and nonfinite probes are rejected and missing files fall back to computed bounce', async (): Promise<void> => {
  const zone = town();
  const stamp = ZONE_LIGHT_BAKES.zones[zone.id]?.probes;
  assert.ok(stamp !== undefined);
  const bytes = sampleFile(zone);
  assert.throws((): BounceVolumeData => readZoneProbes(zone, 'old', bytes, 1), /Mismatched/);
  assert.throws((): BounceVolumeData => readZoneProbes(zone, stamp, bytes.subarray(1), 1), /Mismatched/);
  new DataView(bytes.buffer).setFloat32(ZONE_PROBES.stampBytes, Number.NaN, true);
  assert.throws((): BounceVolumeData => readZoneProbes(zone, stamp, bytes, 1), /Invalid/);
  const bounce = createZoneBounce(content, zone, {
    useWorker: false,
    loadProbes: (): Promise<Uint8Array> => Promise.reject(new Error('offline')),
  });
  try {
    const stats = await bounce.ready;
    assert.ok(stats !== null && stats.pageCount > 1);
  } finally {
    bounce.dispose();
  }
});

void test('a late probe response cannot illuminate the next zone', async (): Promise<void> => {
  const zone = town();
  const signals: AbortSignal[] = [];
  const bounce = createZoneBounce(content, zone, {
    loadProbes(_path: string, signal: AbortSignal): Promise<Uint8Array> {
      signals.push(signal);
      return Promise.resolve(sampleFile(zone));
    },
  });
  bounce.dispose();
  assert.equal(signals[0]?.aborted, true);
  assert.equal(await bounce.ready, null);
  assert.equal(ZONE_BOUNCE_UNIFORMS.uBouncePageGrid.value.z, 0);
});
