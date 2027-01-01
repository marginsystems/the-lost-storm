import type { MeshStandardMaterial } from 'three';
import type { Content, ZoneDef } from '../../sim/content/types.ts';
import type { BounceArrival } from '../three-kit/bounce-light/arrival.ts';
import { createBounceArrival } from '../three-kit/bounce-light/arrival.ts';
import type { BounceGpuVolume, BounceUniforms } from '../three-kit/bounce-light/three-adapter.ts';
import {
  clearBounceVolume,
  createBounceUniforms,
  installBounceVolume,
  patchStandardMaterial,
  setBounceStrength,
  setBounceWetness,
} from '../three-kit/bounce-light/three-adapter.ts';
import type { BounceScene, BounceStats, BounceVolumeData } from '../three-kit/bounce-light/types.ts';
import type { BounceBakeAsyncOptions, BounceWorkerLike } from '../three-kit/bounce-light/worker-client.ts';
import { bakeBounceLightAsync } from '../three-kit/bounce-light/worker-client.ts';
import { withPackedLamps } from '../three-kit/packed-lamps.ts';
import { assetUrl } from './asset-url.ts';
import { withBouncePlaced } from './lit-place.ts';
import { buildZoneBounceScene } from './zone-bounce-scene.ts';
import { ZONE_LIGHT_BAKES } from './zone-light-bake.ts';
import { readZoneProbes, zoneProbePath } from './zone-probes.ts';

export const ZONE_BOUNCE = {
  arrivalSeconds: 0.65,
  diffuseGain: 1.75,
  ambientFloor: 0.16,
  specularGain: 0.52,
  wetSpecularBoost: 1.5,
  wetRoadSheen: 0.56,
  clearcoatGain: 0.5,
  volcanicPulseDepth: 0.045,
  volcanicPulseRate: 0.72,
} as const;

export const ZONE_BOUNCE_UNIFORMS: BounceUniforms = createBounceUniforms({
  diffuseGain: ZONE_BOUNCE.diffuseGain,
  ambientFloor: ZONE_BOUNCE.ambientFloor,
  specularGain: ZONE_BOUNCE.specularGain,
  wetSpecularBoost: ZONE_BOUNCE.wetSpecularBoost,
  wetRoadSheen: ZONE_BOUNCE.wetRoadSheen,
  clearcoatGain: ZONE_BOUNCE.clearcoatGain,
});

export interface ZoneBounceOptions {
  readonly useWorker?: boolean;
  readonly createWorker?: () => BounceWorkerLike | null;
  readonly loadProbes?: ProbeLoader;
}

type ProbeLoader = (path: string, signal: AbortSignal) => Promise<Uint8Array>;

async function fetchProbes(path: string, signal: AbortSignal): Promise<Uint8Array> {
  const response: Response = await fetch(assetUrl(path), { signal });
  if (!response.ok) throw new Error(`Probe request failed (${response.status})`);
  return new Uint8Array(await response.arrayBuffer());
}

export interface ZoneBounce {
  readonly ready: Promise<BounceStats | null>;
  update(time: number): void;
  stats(): BounceStats | null;
  dispose(): void;
}

let activeOwner: symbol | null = null;
let activeGpu: BounceGpuVolume | null = null;

export function patchZoneBounceMaterial(material: MeshStandardMaterial): MeshStandardMaterial {
  return withBouncePlaced(patchStandardMaterial(withPackedLamps(material), ZONE_BOUNCE_UNIFORMS));
}

export function withZoneBounceSuspended<T>(work: () => T): T {
  const saved: number = ZONE_BOUNCE_UNIFORMS.uBounceStrength.value;
  ZONE_BOUNCE_UNIFORMS.uBounceStrength.value = 0;
  try {
    return work();
  } finally {
    ZONE_BOUNCE_UNIFORMS.uBounceStrength.value = saved;
  }
}

export function isVolcanicZone(content: Content, zone: ZoneDef): boolean {
  if (zone.falls.length > 0) return true;
  for (const surfaceId of Object.values(zone.floors)) {
    if (content.surfaces.get(surfaceId)?.glow !== null && content.surfaces.get(surfaceId)?.glow !== undefined) return true;
  }
  for (const blend of zone.terrain?.blends ?? []) {
    if (content.surfaces.get(blend.surface)?.glow !== null && content.surfaces.get(blend.surface)?.glow !== undefined) return true;
  }
  return false;
}

export function createZoneBounce(content: Content, zone: ZoneDef, options?: ZoneBounceOptions): ZoneBounce {
  const owner: symbol = Symbol(`zone-bounce:${zone.id}`);
  activeOwner = owner;
  clearBounceVolume(ZONE_BOUNCE_UNIFORMS, activeGpu);
  activeGpu = null;

  const scene: BounceScene | null = buildZoneBounceScene(content, zone);
  if (scene === null) {
    setBounceWetness(ZONE_BOUNCE_UNIFORMS, 0);
    return {
      ready: Promise.resolve(null),
      update(): void {},
      stats(): BounceStats | null {
        return null;
      },
      dispose(): void {
        if (activeOwner !== owner) return;
        activeOwner = null;
        clearBounceVolume(ZONE_BOUNCE_UNIFORMS, activeGpu);
        activeGpu = null;
      },
    };
  }

  const abort: AbortController = new AbortController();
  const arrival: BounceArrival = createBounceArrival({ seconds: ZONE_BOUNCE.arrivalSeconds });
  const token: number = arrival.begin();
  const volcanic: boolean = isVolcanicZone(content, zone);
  let disposed: boolean = false;
  let installedStats: BounceStats | null = null;

  const bakeOptions: BounceBakeAsyncOptions = {
    signal: abort.signal,
    ...(options?.useWorker === undefined ? {} : { useWorker: options.useWorker }),
    ...(options?.createWorker === undefined ? {} : { createWorker: options.createWorker }),
  };

  const stamp: string | undefined = ZONE_LIGHT_BAKES.zones[zone.id]?.probes;
  const load: ProbeLoader | undefined = options?.loadProbes ?? (typeof window === 'undefined' ? undefined : fetchProbes);
  const volumeReady: Promise<BounceVolumeData | null> = stamp === undefined || load === undefined
    ? bakeBounceLightAsync(scene, bakeOptions)
    : load(zoneProbePath(zone.id), abort.signal)
      .then((bytes: Uint8Array): BounceVolumeData | null => disposed || activeOwner !== owner ? null : readZoneProbes(zone, stamp, bytes, scene.lights.length))
      .catch((): Promise<BounceVolumeData | null> => bakeBounceLightAsync(scene, bakeOptions));

  const ready: Promise<BounceStats | null> = volumeReady
    .then((volume): BounceStats | null => {
      if (disposed || activeOwner !== owner || volume === null) return null;
      activeGpu = installBounceVolume(ZONE_BOUNCE_UNIFORMS, volume, activeGpu);
      setBounceWetness(ZONE_BOUNCE_UNIFORMS, zone.weather.wet);
      arrival.markReady(token);
      installedStats = volume.stats;
      return volume.stats;
    })
    .catch((): null => null);

  return {
    ready,
    update(time: number): void {
      if (disposed || activeOwner !== owner || !arrival.isReady()) return;
      const base: number = arrival.update(1, time);
      const pulse: number = volcanic ? 1 - ZONE_BOUNCE.volcanicPulseDepth * (1 - Math.sin(time * ZONE_BOUNCE.volcanicPulseRate)) : 1;
      setBounceStrength(ZONE_BOUNCE_UNIFORMS, base * pulse);
    },
    stats(): BounceStats | null {
      return installedStats;
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      abort.abort();
      arrival.reset();
      if (activeOwner !== owner) return;
      activeOwner = null;
      clearBounceVolume(ZONE_BOUNCE_UNIFORMS, activeGpu);
      activeGpu = null;
    },
  };
}
