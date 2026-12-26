import type { ChatDock } from '../hideout/chat-dock.ts';
import type { PhoneEmotes } from './phone-emotes.ts';
import type { Rect } from './phone-layout.ts';
import { overlaps } from './phone-layout.ts';

const CHIP_TOUCH_HEIGHT = 44;

export interface CoveredControls {
  readonly chip: boolean;
  readonly sheet: boolean;
  readonly emotes: boolean;
}

export function coveredByDetails(details: Rect | null, dock: ChatDock | null, emotes: PhoneEmotes | null): CoveredControls {
  const covers = (rect: Rect): boolean => details !== null && overlaps(details, rect);
  const chip: Rect | undefined = dock?.chip;
  const extra: number = chip === undefined ? 0 : Math.max(0, CHIP_TOUCH_HEIGHT - chip.h);
  return {
    chip: chip !== undefined && covers({ ...chip, y: chip.y - extra, h: chip.h + extra }),
    sheet: dock !== null && covers(dock.sheet),
    emotes: emotes !== null && (covers(emotes.button) || covers(emotes.tray)),
  };
}
