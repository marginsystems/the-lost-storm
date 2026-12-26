import type { StageSpace } from './lobby-framing.ts';

export interface LobbyView {
  readonly width: number;
  readonly tall: number;
  readonly space: StageSpace;
}

export const VIEWS = {
  laptop: { width: 1440, tall: 900, space: { left: 498, top: 28, width: 621, height: 800 } },
  screen: { width: 1720, tall: 968, space: { left: 725, top: 28, width: 668, height: 868 } },
  panorama: { width: 2560, tall: 1080, space: { left: 915, top: 28, width: 1317, height: 980 } },
  window: { width: 960, tall: 620, space: { left: 274, top: 28, width: 421, height: 520 } },
  landscape: { width: 844, tall: 390, space: { left: 402, top: 12, width: 430, height: 316 } },
  tablet: { width: 768, tall: 1024, space: { left: 367, top: 28, width: 384, height: 916 } },
  phone: { width: 390, tall: 844, space: { left: 16, top: 16, width: 358, height: 374 } },
} as const satisfies Record<string, LobbyView>;
