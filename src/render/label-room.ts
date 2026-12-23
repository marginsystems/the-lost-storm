import type { SafeInsets } from '../mobile/phone-layout.ts';
import type { ViewSize } from './label-edge.ts';
import type { ScreenRect } from './label-stack.ts';

export const LABEL_ROOM = {
  textAir: 20,
} as const;

export const SPOKEN_LINES: readonly string[] = ['.hud-bark.visible > .bark-name', '.hud-bark.visible > .bark-text'];

export const SMALL_CARDS: readonly string[] = [
  '.tc-rotate.on',
  '.save-notice.on',
  '.stall-notice.on',
  '.update-notice.on',
  '.party-invite.shown',
  '.social-toast:not(.leaving)',
  ...['.ask-line', '.keep-card', '.community-nudge'].map((card: string): string => `${card}[data-shown='on']`),
  '.ph-chat-dock > .hideout-chat > .chat-chip',
];

export function withAir(rect: ScreenRect, air: number): ScreenRect {
  return { left: rect.left, top: rect.top - air, right: rect.right, bottom: rect.bottom + air };
}

export function textRoom(rect: ScreenRect): ScreenRect {
  return withAir(rect, LABEL_ROOM.textAir);
}

export function notchBands(safe: SafeInsets | null, view: ViewSize): readonly ScreenRect[] {
  if (safe === null) return [];
  const bands: ScreenRect[] = [];
  const tall: { readonly top: number; readonly bottom: number } = { top: -view.height, bottom: view.height * 2 };
  if (safe.left > 0) bands.push({ left: -view.width, right: safe.left, ...tall });
  if (safe.right > 0) bands.push({ left: view.width - safe.right, right: view.width * 2, ...tall });
  if (safe.top > 0) bands.push({ left: -view.width, right: view.width * 2, top: -view.height, bottom: safe.top });
  return bands;
}
