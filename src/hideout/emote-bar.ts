import { gestureOf } from '../../sim/content/gestures.ts';
import { tierReaches } from '../../sim/content/supporter.ts';
import type { SupporterTier } from '../../sim/content/supporter.ts';
import { key, t } from '../../sim/text/translate.ts';
import { iconSvg } from '../hud/icons.ts';
import { createCrestIcon } from '../site/crest-icon.ts';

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
  unlock: key('Unlock'),
  onceMs: 2200,
  moveThreshold: 0.08,
  crestSize: 11,
} as const;

const PERK_HINT_LABELS: Readonly<Record<SupporterTier, string>> = {
  wayfarer: key('Wayfarer perk'),
  stormkeeper: key('Stormkeeper perk'),
  warden: key('Warden Patron perk'),
};

export interface ActiveEmote {
  readonly id: string;
  readonly at: number;
}

export interface EmoteState {
  readonly active: ActiveEmote | null;
}

export type EmoteAvailability =
  | { readonly kind: 'hidden' }
  | { readonly kind: 'open' }
  | { readonly kind: 'locked'; readonly tier: SupporterTier };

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

export function emoteAvailability(id: string, clips: readonly string[] | undefined, tier: SupporterTier | null, hasSupport: boolean): EmoteAvailability {
  const gesture = gestureOf(id);
  if (gesture === null) return { kind: 'hidden' };
  if (clips !== undefined && !clips.includes(gesture.clip)) return { kind: 'hidden' };
  if (tierReaches(tier, gesture.supporter)) return { kind: 'open' };
  if (hasSupport && gesture.supporter !== null) return { kind: 'locked', tier: gesture.supporter };
  return { kind: 'hidden' };
}

export function perkHintLabel(tier: SupporterTier): string {
  return t(PERK_HINT_LABELS[tier]);
}

export interface EmoteBarOptions {
  readonly root: HTMLElement;
  readonly events: Window;
  readonly clock?: () => number;
  readonly supportUrl?: string | null;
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

function applyAvailability(button: HTMLButtonElement, availability: EmoteAvailability): void {
  button.hidden = availability.kind === 'hidden';
  button.classList.toggle('locked', availability.kind === 'locked');
  if (availability.kind === 'locked') button.dataset['tier'] = availability.tier;
  else delete button.dataset['tier'];
}

export function createEmoteBar(options: EmoteBarOptions): EmoteBar {
  const clock: () => number = options.clock ?? ((): number => Date.now());
  const supportUrl: string | null = options.supportUrl ?? null;
  const hasSupport: boolean = supportUrl !== null;
  const element: HTMLDivElement = make('div', 'emote-bar', options.root);
  const tray: HTMLDivElement = make('div', 'emote-tray', element);
  const grid: HTMLDivElement = make('div', 'emote-grid', tray);
  let perkBox: HTMLDivElement | null = null;
  let perkLabel: HTMLSpanElement | null = null;
  if (supportUrl !== null) {
    perkBox = make('div', 'emote-perk', tray);
    perkBox.inert = true;
    const perkInner: HTMLDivElement = make('div', 'emote-perk-in', perkBox);
    const perkRow: HTMLDivElement = make('div', 'emote-perk-row', perkInner);
    perkLabel = make('span', 'emote-perk-label', perkRow);
    const perkLink: HTMLAnchorElement = make('a', 'emote-perk-link', perkRow);
    perkLink.href = supportUrl;
    perkLink.target = '_blank';
    perkLink.rel = 'noopener noreferrer';
    perkLink.textContent = t(EMOTE_BAR.unlock);
  }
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
  let hintEmoteId: string | null = null;
  const buttons: Map<string, HTMLButtonElement> = new Map<string, HTMLButtonElement>();

  const setHint = (next: { readonly id: string; readonly tier: SupporterTier } | null): void => {
    hintEmoteId = next?.id ?? null;
    for (const [id, button] of buttons) button.classList.toggle('selected', id === hintEmoteId);
    if (perkBox === null || perkLabel === null) return;
    const active: boolean = next !== null;
    perkBox.classList.toggle('shown', active);
    perkBox.inert = !active;
    if (next === null) return;
    perkBox.dataset['tier'] = next.tier;
    const text: HTMLSpanElement = document.createElement('span');
    text.textContent = perkHintLabel(next.tier);
    perkLabel.replaceChildren(createCrestIcon(next.tier, EMOTE_BAR.crestSize), text);
  };

  const setOpen = (next: boolean): void => {
    if (open === next) return;
    open = next;
    element.classList.toggle('expanded', open);
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (!open) setHint(null);
  };

  const renderState = (): void => {
    const activeId: string | null = state.active?.id ?? null;
    toggle.classList.toggle('active', activeId !== null);
    for (const [id, button] of buttons) button.classList.toggle('active', id === activeId);
  };

  for (const emote of HIDEOUT_EMOTES) {
    const button: HTMLButtonElement = make('button', 'emote-btn', grid);
    button.type = 'button';
    const gesture = gestureOf(emote.id);
    if (gesture !== null && gesture.supporter !== null) {
      const crest: HTMLSpanElement = make('span', 'emote-crest', button);
      crest.setAttribute('aria-hidden', 'true');
      crest.append(createCrestIcon(gesture.supporter, EMOTE_BAR.crestSize));
    }
    make('span', 'emote-btn-text', button).textContent = t(emote.label);
    applyAvailability(button, emoteAvailability(emote.id, undefined, null, hasSupport));
    button.addEventListener('click', (): void => {
      const current: EmoteAvailability = emoteAvailability(emote.id, shownClips, shownTier, hasSupport);
      if (current.kind === 'locked') {
        setHint(hintEmoteId === emote.id ? null : { id: emote.id, tier: current.tier });
        return;
      }
      if (current.kind !== 'open') return;
      setHint(null);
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
        for (const [id, button] of buttons) applyAvailability(button, emoteAvailability(id, clips, tier, hasSupport));
        setHint(null);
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
