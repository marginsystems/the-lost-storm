import type { SafeInsets } from './phone-layout.ts';

export const SAFE_AREA = {
  probeClass: 'tc-safe',
} as const;

const px = (value: string): number => {
  const parsed: number = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

export function readSafe(probe: Element): SafeInsets {
  const style: CSSStyleDeclaration = getComputedStyle(probe);
  return { top: px(style.paddingTop), right: px(style.paddingRight), bottom: px(style.paddingBottom), left: px(style.paddingLeft) };
}

export function pageSafe(): SafeInsets | null {
  const probe: Element | null = document.querySelector(`.${SAFE_AREA.probeClass}`);
  return probe === null ? null : readSafe(probe);
}
