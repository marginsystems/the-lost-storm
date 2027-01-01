import type { MistQuality } from '../settings/settings.ts';

export interface MistDetail {
  readonly layers: readonly number[];
  readonly shadeScale: number;
}

export interface MistSheet {
  readonly which: number;
  readonly opacity: number;
}

export const MIST_DETAIL: Readonly<Record<MistQuality, MistDetail>> = {
  full: { layers: [0, 1, 2, 3, 4], shadeScale: 1 / 2 },
  light: { layers: [0, 2, 4], shadeScale: 1 / 3 },
};

function hiding(sheets: readonly MistSheet[]): number {
  return sheets.reduce((sum: number, sheet: MistSheet): number => sum + Math.log(1 - sheet.opacity), 0);
}

export function sheetOpacities(sheets: readonly MistSheet[], detail: MistDetail): readonly (number | null)[] {
  const stays = (sheet: MistSheet): boolean => detail.layers.includes(sheet.which);
  const kept: readonly MistSheet[] = sheets.filter(stays);
  if (kept.length === 0) return sheets.map((sheet: MistSheet): number => sheet.opacity);
  const share: number = hiding(sheets) / hiding(kept);
  return sheets.map((sheet: MistSheet): number | null => (stays(sheet) ? 1 - (1 - sheet.opacity) ** share : null));
}
