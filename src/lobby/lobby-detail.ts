import type { GraphicsPreset } from '../settings/settings.ts';

export const LOBBY_DETAIL = {
  fullFrom: 0.5,
  leastSky: 0.5,
  thinSamples: 2,
  samples: 4,
} as const;

export interface LobbyDetail {
  readonly bloom: boolean;
  readonly bothClouds: boolean;
  readonly samples: number;
  readonly sky: number;
}

export function lobbyDetail(preset: Pick<GraphicsPreset, 'bloom' | 'effectsDensity'>): LobbyDetail {
  const full: boolean = preset.effectsDensity >= LOBBY_DETAIL.fullFrom;
  return {
    bloom: preset.bloom,
    bothClouds: full,
    samples: full ? LOBBY_DETAIL.samples : LOBBY_DETAIL.thinSamples,
    sky: Math.min(1, Math.max(LOBBY_DETAIL.leastSky, preset.effectsDensity)),
  };
}
