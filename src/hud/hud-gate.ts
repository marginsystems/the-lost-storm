import type { HudPart, HudView } from '../../sim/world/hud.ts';
import { HUD_PARTS, hudHidden, hudView } from '../../sim/world/hud.ts';
import type { World } from '../../sim/world/types.ts';
import type { HudPanel } from './hud-api.ts';

export const HUD_GATE = {
  roots: ['#hud', '#hud > .hud-bottom', '.tc'],
  loose: ['.tc-rotate'],
  open: ['#overlays'],
  above: ['.ctx-notice'],
  keep: ['pause', 'hud-fps', 'ctx-notice', 'stall-notice', 'save-notice', 'update-notice', 'elsewhere-card', 'name-echo', 'reader-veil', 'tc-stick', 'fb', 'hud-bottom', 'hud-hint'],
  faint: 'tc-stick',
  faintIdle: 0.3,
  faintHeld: 0.85,
  revealAnimation: 'hud-gate-reveal',
  hideAnimation: 'hud-gate-hide',
  partAnimation: 'hud-part-in',
  partAttribute: 'data-hud-part',
  seatClass: 'hud-seat',
  seatAnimation: 'hud-seat-in',
} as const;

export type HudGateState = 'closed' | 'opening' | 'open' | 'closing';

export function hudSeen(gate: string | undefined): boolean {
  return gate !== 'closed' && gate !== 'closing';
}

export interface HudGateTarget {
  readonly dataset: DOMStringMap;
}

export interface HudGate {
  set(hidden: boolean, veiled?: boolean): void;
  show(view: HudView): void;
  settle(animation: string): void;
  state(): HudGateState;
}

function covered(): string {
  const keep: string = HUD_GATE.keep.map((name: string): string => `.${name}`).join(', ');
  const children: string[] = HUD_GATE.roots.map((root: string): string => `${root} > :not(${keep})`);
  return [...children, ...HUD_GATE.loose].join(',\n');
}

function parted(selectors: string): string {
  return selectors
    .split(',\n')
    .map((selector: string): string => `${selector}[${HUD_GATE.partAttribute}]`)
    .join(',\n');
}

function scoped(state: HudGateState, selectors: string): string {
  return selectors
    .split(',\n')
    .map((selector: string): string => `body[data-hud-gate='${state}'] ${selector}`)
    .join(',\n');
}

export function partCss(): string {
  const unearned = (suffix: string): string => HUD_PARTS.map((name: HudPart): string => `body[data-hud-show]:not([data-hud-show~='${name}']) [${HUD_GATE.partAttribute}~='${name}']${suffix}`).join(',\n');
  return `${unearned(`:not(.${HUD_GATE.seatClass})`)} {
  display: none !important;
}

${unearned(`.${HUD_GATE.seatClass}`)} {
  visibility: hidden !important;
  opacity: 0 !important;
  pointer-events: none !important;
  animation: none !important;
}

[${HUD_GATE.partAttribute}] {
  animation: ${HUD_GATE.partAnimation} var(--spring-snappy-ms) var(--spring-snappy);
}

[${HUD_GATE.partAttribute}].${HUD_GATE.seatClass} {
  animation: ${HUD_GATE.seatAnimation} var(--spring-smooth-ms) var(--spring-smooth);
}

@keyframes ${HUD_GATE.seatAnimation} {
  from {
    opacity: 0;
    translate: 0 8px;
  }
}

@keyframes ${HUD_GATE.partAnimation} {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}
`;
}

const PANEL_PARTS: Readonly<Record<HudPanel, HudPart>> = { inventory: 'inventory', character: 'character', tree: 'chart', map: 'map' };

export function panelPart(panel: HudPanel): HudPart {
  return PANEL_PARTS[panel];
}

export function tagPart(element: HTMLElement, part: HudPart): void {
  element.setAttribute(HUD_GATE.partAttribute, part);
}

export function seatPart(element: HTMLElement, part: HudPart): void {
  tagPart(element, part);
  element.classList.add(HUD_GATE.seatClass);
}

export function shownData(view: HudView): Readonly<Record<'hudShow', string>> {
  return { hudShow: view.parts.join(' ') };
}

export function hudGateCss(): string {
  const hidden: string = scoped('closed', covered());
  const revealing: string = scoped('opening', covered());
  const hiding: string = scoped('closing', covered());
  const faint: string = `body[data-hud-gate='closed'] .${HUD_GATE.faint}`;
  const part: string = `${HUD_GATE.partAnimation} var(--spring-snappy-ms) var(--spring-snappy)`;
  const reveal: string = `${HUD_GATE.revealAnimation} var(--spring-smooth-ms) var(--spring-smooth) both`;
  const hide: string = `${HUD_GATE.hideAnimation} var(--spring-smooth-ms) var(--spring-smooth) both`;
  return `${hidden} {
  filter: opacity(0) !important;
  visibility: hidden !important;
  pointer-events: none !important;
}

${faint} {
  opacity: ${HUD_GATE.faintIdle};
}

${faint}.on {
  opacity: ${HUD_GATE.faintHeld};
}

${revealing} {
  animation: ${reveal};
}

${parted(revealing)} {
  animation: ${reveal}, ${part};
}

${hiding} {
  pointer-events: none !important;
  animation: ${hide};
}

${parted(hiding)} {
  animation: ${hide}, ${part};
}

@keyframes ${HUD_GATE.revealAnimation} {
  from {
    filter: opacity(0);
  }
  to {
    filter: opacity(1);
  }
}

@keyframes ${HUD_GATE.hideAnimation} {
  from {
    filter: opacity(1);
  }
  to {
    filter: opacity(0);
  }
}

${partCss()}`;
}

export function createHudGate(body: HudGateTarget, hidden: boolean): HudGate {
  let state: HudGateState = hidden ? 'closed' : 'open';
  body.dataset['hudGate'] = state;
  const write = (key: string, value: string): void => {
    if (body.dataset[key] !== value) body.dataset[key] = value;
  };
  return {
    show(view: HudView): void {
      write('hudShow', shownData(view).hudShow);
    },
    set(next: boolean, veiled: boolean = false): void {
      if (veiled) {
        state = next ? 'closed' : 'open';
        write('hudGate', state);
        return;
      }
      const wanted: HudGateState = next ? (state === 'closed' ? 'closed' : 'closing') : state === 'closed' || state === 'closing' ? 'opening' : state;
      if (wanted === state) return;
      state = wanted;
      body.dataset['hudGate'] = state;
    },
    settle(animation: string): void {
      const settled: HudGateState | null = state === 'opening' && animation === HUD_GATE.revealAnimation ? 'open' : state === 'closing' && animation === HUD_GATE.hideAnimation ? 'closed' : null;
      if (settled === null) return;
      state = settled;
      body.dataset['hudGate'] = state;
    },
    state(): HudGateState {
      return state;
    },
  };
}

export function followWorld(gate: HudGate, world: World, reading: boolean, veiled: boolean = false): void {
  gate.set(hudHidden(world) || (reading && (gate.state() === 'closed' || gate.state() === 'closing')), veiled);
  gate.show(hudView(world));
}
