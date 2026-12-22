import { gestureOf } from '../../sim/content/gestures.ts';
import { tierReaches } from '../../sim/content/supporter.ts';
import type { SupporterTier } from '../../sim/content/supporter.ts';
import { key, t } from '../../sim/text/translate.ts';
import { iconSvg } from '../hud/icons.ts';

export interface EmoteDef {
  readonly id: string;
  readonly label: string;
}

export const HIDEOUT_EMOTES: readonly EmoteDef[] = [
  { id: 'high_wave', label: key('Wave') },
  { id: 'court_bow', label: key('Take a bow') },
  { id: 'festival_step', label: key('Dance') },
  { id: 'storm_salute', label: key('Salute') },
  { id: 'victory_cheer', label: key('Cheer') },
  { id: 'call_storm', label: key('Call the storm') },
  { id: 'nod', label: key('Nod') },
  { id: 'shake', label: key('Shake') },
  { id: 'call', label: key('Call') },
  { id: 'arms_folded', label: key('Fold Arms') },
  { id: 'crouch', label: key('Crouch') },
  { id: 'sit', label: key('Sit') },
];

export const EMOTE_BAR = {
  title: key('Emotes'),
  onceMs: 2200,
  moveThreshold: 0.08,
} as const;

export interface ActiveEmote {
  readonly id: string;
  readonly at: number;
}

export interface EmoteState {
  readonly active: ActiveEmote | null;
}

export const NO_EMOTE: EmoteState = { active: null };

export function pickEmote(state: EmoteState, id: string, now: number): EmoteState {
  const gesture = gestureOf(id);
  if (gesture === null) return state;
  if (gesture.plays !== 'once' && state.active?.id === gesture.id) return NO_EMOTE;
  return { active: { id: gesture.id, at: Math.max(0, Math.round(now)) } };
}

export function stepEmote(state: EmoteState, now: number, moving: boolean, acting: boolean): EmoteState {
  if (state.active === null) return state;
  if (moving || acting) return NO_EMOTE;
  const gesture = gestureOf(state.active.id);
  if (gesture === null) return NO_EMOTE;
  if (gesture.plays === 'once' && now - state.active.at >= EMOTE_BAR.onceMs) return NO_EMOTE;
  return state;
}

export function offersEmote(id: string, clips: readonly string[] | undefined, tier: SupporterTier | null): boolean {
  const gesture = gestureOf(id);
  return gesture !== null && tierReaches(tier, gesture.supporter) && (clips === undefined || clips.includes(gesture.clip));
}

export interface EmoteBarOptions {
  readonly root: HTMLElement;
  readonly events: Window;
  readonly clock?: () => number;
}

export interface EmoteBar {
  readonly element: HTMLDivElement;
  active(): ActiveEmote | null;
  frame(visible: boolean, now: number, moving: boolean, acting: boolean, clips?: readonly string[], tier?: SupporterTier | null): void;
}

function make<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, parent: HTMLElement): HTMLElementTagNameMap[K] {
  const made: HTMLElementTagNameMap[K] = document.createElement(tag);
  made.className = className;
  parent.append(made);
  return made;
}

export function createEmoteBar(options: EmoteBarOptions): EmoteBar {
  const clock: () => number = options.clock ?? ((): number => Date.now());
  const element: HTMLDivElement = make('div', 'emote-bar', options.root);
  const tray: HTMLDivElement = make('div', 'emote-tray', element);
  const toggle: HTMLButtonElement = make('button', 'emote-toggle', element);
  toggle.type = 'button';
  make('span', 'emote-icon', toggle).innerHTML = iconSvg('emote');
  make('span', 'emote-label', toggle).textContent = t(EMOTE_BAR.title);
  toggle.setAttribute('aria-label', t(EMOTE_BAR.title));
  toggle.setAttribute('aria-expanded', 'false');

  let state: EmoteState = NO_EMOTE;
  let open: boolean = false;
  let shownClips: readonly string[] | undefined;
  let shownTier: SupporterTier | null = null;
  let shown: boolean = false;
  const buttons: Map<string, HTMLButtonElement> = new Map<string, HTMLButtonElement>();

  const setOpen = (next: boolean): void => {
    if (open === next) return;
    open = next;
    element.classList.toggle('expanded', open);
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
  };

  const renderState = (): void => {
    const activeId: string | null = state.active?.id ?? null;
    toggle.classList.toggle('active', activeId !== null);
    for (const [id, button] of buttons) button.classList.toggle('active', id === activeId);
  };

  for (const emote of HIDEOUT_EMOTES) {
    const button: HTMLButtonElement = make('button', 'emote-btn', tray);
    button.type = 'button';
    button.hidden = !offersEmote(emote.id, undefined, null);
    button.textContent = t(emote.label);
    button.addEventListener('click', (): void => {
      state = pickEmote(state, emote.id, clock());
      renderState();
      setOpen(false);
    });
    buttons.set(emote.id, button);
  }

  toggle.addEventListener('click', (): void => {
    setOpen(!open);
  });

  options.events.addEventListener(
    'pointerdown',
    (event: PointerEvent): void => {
      if (!open) return;
      const target: EventTarget | null = event.target;
      if (target instanceof Node && element.contains(target)) return;
      setOpen(false);
    },
    { capture: true },
  );

  return {
    element,
    active: (): ActiveEmote | null => state.active,
    frame(visible: boolean, now: number, moving: boolean, acting: boolean, clips?: readonly string[], tier: SupporterTier | null = null): void {
      if (shownClips !== clips || shownTier !== tier) {
        shownClips = clips;
        shownTier = tier;
        for (const [id, button] of buttons) button.hidden = !offersEmote(id, clips, tier);
        state = NO_EMOTE;
        renderState();
      }
      if (visible !== shown) {
        shown = visible;
        element.classList.toggle('shown', shown);
        if (!shown) setOpen(false);
      }
      const next: EmoteState = visible ? stepEmote(state, now, moving, acting) : NO_EMOTE;
      if (next !== state) {
        state = next;
        renderState();
      }
    },
  };
}
