import type { QualityName } from '../mobile/quality.ts';
import type { PlaceAdvice } from './tree-search.ts';

export interface ChartContents {
  refresh(): void;
  update(dt: number): void;
  warm(): void;
  point(advice: PlaceAdvice): void;
}

export function treeContents(tier: QualityName, build: () => ChartContents): ChartContents {
  if (tier === 'desktop') return build();
  let panel: ChartContents | null = null;
  const show = (): ChartContents => panel ??= build();
  return {
    refresh: (): void => show().refresh(),
    point: (advice: PlaceAdvice): void => show().point(advice),
    update: (dt: number): void => panel?.update(dt),
    warm(): void {},
  };
}
