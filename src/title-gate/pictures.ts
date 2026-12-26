import type { GateWindowName } from './frame.ts';
import type { GateUrls } from './orders.ts';

import { STORM_SKY } from './panorama.ts';

const SHARED: Omit<GateUrls, 'plate' | 'shares' | 'depth'> = {
  sky: STORM_SKY.url,
  far: new URL('./scene/far.webp', import.meta.url).href,
  posts: new URL('./scene/posts.webp', import.meta.url).href,
  doors: new URL('./scene/doors.webp', import.meta.url).href,
  relief: new URL('./scene/relief.webp', import.meta.url).href,
  bars: new URL('./scene/bars.webp', import.meta.url).href,
  passage: new URL('./scene/passage.webp', import.meta.url).href,
};

const PLATES: Readonly<Record<GateWindowName, GateUrls>> = {
  wide: {
    ...SHARED,
    plate: new URL('./scene/wide.webp', import.meta.url).href,
    shares: new URL('./scene/wide-shares.webp', import.meta.url).href,
    depth: new URL('./scene/wide-depth.webp', import.meta.url).href,
  },
  tall: {
    ...SHARED,
    plate: new URL('./scene/tall.webp', import.meta.url).href,
    shares: new URL('./scene/tall-shares.webp', import.meta.url).href,
    depth: new URL('./scene/tall-depth.webp', import.meta.url).href,
  },
};

export function gateUrls(plate: GateWindowName): GateUrls {
  return PLATES[plate];
}
