import type { FlaskResource } from '../../sim/content/flasks.ts';
import type { HudView } from '../../sim/world/hud.ts';
import { hudView, manaShown } from '../../sim/world/hud.ts';
import { HUD_GATE, tagPart } from '../hud/hud-gate.ts';
import { createStrideWatch, hasFought } from './stride-watch.ts';
import type { StrideWatch } from './stride-watch.ts';
import type { SkillDef } from '../../sim/content/types.ts';
import type { Vec2 } from '../../sim/math.ts';
import { readyToRepeat } from '../../sim/world/skills.ts';
import { glidesWith } from '../../sim/world/momentum.ts';
import type { Command, FlaskState, SkillCommand, World } from '../../sim/world/types.ts';
import { cannotStep } from '../../sim/world/movement.ts';
import type { KeyValueStore } from '../backend/backend.ts';
import { el, pulseClass } from '../hud/dom.ts';
import { flaskGauge, readFlask } from '../hud/flask-gauge.ts';
import { createSkillCountdown } from '../hud/skill-countdown.ts';
import { createVessel } from '../hud/flask-vessel.ts';
import type { Hud } from '../hud/hud-api.ts';
import { FINGER } from '../hud/hint-glyph.ts';
import { iconSvg } from '../hud/icons.ts';
import type { Input } from '../input.ts';
import { beginWorldPress } from './world-press.ts';
import type { WorldPress } from './world-press.ts';
import type { ItemNames } from '../render/item-names.ts';
import { INPUT } from '../input.ts';
import { createBrowserStore } from '../storage.ts';
import type { ButtonInputs, ButtonPlan, FlaskEntry, SkillBarEntry, StickReading, TouchButton } from './touch-map.ts';
import { aimedSkill, autoAimTarget, buttonInputsChanged, buttonKey, createButtonInputs, glideAim, clampKnob, facingVector, isTap, joinsPinch, movedIndex, pinchWheelDelta, planButtons, readStick, startsStick, stickDirection, stickMove, TOUCH, touchButtons } from './touch-map.ts';
import type { ChatDock } from '../hideout/chat-dock.ts';
import { CHAT_DOCK, chatDock } from '../hideout/chat-dock.ts';
import { HIDEOUT_EMOTES } from '../hideout/emote-bar.ts';
import type { PhoneEmotes } from './phone-emotes.ts';
import { phoneEmotes } from './phone-emotes.ts';
import { coveredByDetails } from './phone-details.ts';
import type { PhoneLayout, PhoneScreen, Rect } from './phone-layout.ts';
import { overlaps, PHONE, phoneLayout } from './phone-layout.ts';
import { readSafe, SAFE_AREA } from './safe-area.ts';
import { arrivedSkills, TOUCH_ARRIVAL } from './touch-arrival.ts';
import { paintTouchButtons } from './touch-paint.ts';
import type { ButtonView } from './touch-paint.ts';
import { createTouchMenu } from './touch-menu.ts';
import { createButtonPresses } from './button-presses.ts';
import type { TouchMenu } from './touch-menu.ts';
import { startRotateHint } from './rotate-hint.ts';
import touchCss from './touch.css?inline';
import touchStickCss from './touch-stick.css?inline';
import touchSheetCss from './touch-sheet.css?inline';
import touchEmotesCss from './touch-emotes.css?inline';
import touchHeldCss from './touch-held.css?inline';
import touchCornerCss from './touch-corner.css?inline';
import touchPointsCss from './touch-points.css?inline';
import touchGlassCss from './touch-glass.css?inline';
import touchTextCss from './touch-text.css?inline';
import touchCardsCss from './touch-cards.css?inline';
import touchTitleCss from './touch-title.css?inline';
import { t } from '../../sim/text/translate.ts';

export interface TouchSetup {
  readonly canvas: HTMLCanvasElement;
  readonly hudRoot: HTMLElement;
  readonly world: World;
  readonly input: Input;
  readonly hud: Hud;
  readonly yaw: number;
  readonly zoomStep: number;
  readonly itemNames: ItemNames;
  zoomBy(wheelDelta: number): void;
  readonly feedback: (() => void) | null;
  openMenu(): void;
}

export interface TouchControls {
  collect(dt: number): Command[];
  update(): void;
}

type Track =
  | { readonly kind: 'stick'; readonly ox: number; readonly oy: number; readonly at: number; moved: boolean; reading: StickReading }
  | { readonly kind: 'world'; x: number; y: number }
  | { readonly kind: 'button'; readonly index: number };

function placeRect(element: HTMLElement, rect: Rect | undefined): void {
  if (rect === undefined) return;
  element.style.left = `${rect.x.toFixed(1)}px`;
  element.style.top = `${rect.y.toFixed(1)}px`;
  element.style.width = `${rect.w.toFixed(1)}px`;
  element.style.height = `${rect.h.toFixed(1)}px`;
}

function applyPhoneLayout(target: HTMLElement, hudRoot: HTMLElement, layout: PhoneLayout, width: number, height: number): void {
  const vars: CSSStyleDeclaration = target.style;
  const set = (name: string, value: number): void => vars.setProperty(name, `${value.toFixed(3)}px`);
  vars.setProperty('--ph-globe-zoom', String(PHONE.globeZoom));
  target.dataset['phTarget'] = layout.target.h > PHONE.targetHeight ? 'tall' : 'short';
  set('--ph-life-x', layout.life.x / PHONE.globeZoom);
  set('--ph-life-y', layout.life.y / PHONE.globeZoom);
  set('--ph-mana-x', layout.mana.x / PHONE.globeZoom);
  set('--ph-mana-y', layout.mana.y / PHONE.globeZoom);
  set('--ph-menu-x', layout.menu.rect.x);
  set('--ph-menu-y', layout.menu.rect.y);
  set('--ph-menu-btn', layout.menu.button);
  set('--ph-menu-gap', layout.menu.gap);
  vars.setProperty('--ph-menu-flow', layout.menu.rail ? 'column' : 'row');
  hudRoot.classList.toggle('ph-map-caption', layout.caption !== null);
  set('--ph-map-size', layout.minimap.w);
  set('--ph-map-rim', Math.round(layout.minimap.w * PHONE.minimapRim));
  set('--ph-map-top', layout.zone.y);
  set('--ph-map-right', width - layout.minimap.x - layout.minimap.w);
  const quests: Rect | null = layout.quests;
  hudRoot.classList.toggle('ph-no-quests', quests === null);
  if (quests !== null) {
    set('--ph-quests-top', quests.y);
    set('--ph-quests-without-map', layout.questsWithoutMap);
    set('--ph-quests-right', width - quests.x - quests.w);
    set('--ph-quests-w', quests.w);
    set('--ph-quests-h', quests.h);
  }
  const xpBottom: number = layout.xp.y + layout.xp.h;
  set('--ph-xp-x', layout.xp.x);
  set('--ph-xp-w', layout.xp.w);
  set('--ph-xp-bottom', height - xpBottom);
  set('--ph-toast-x', layout.toast.x);
  set('--ph-toast-y', layout.toast.y);
  set('--ph-toast-w', layout.toast.w);
  set('--ph-toast-bottom', height - layout.toast.y - layout.toast.h);
  set('--ph-bark-x', layout.bark.x);
  set('--ph-bark-bottom', height - layout.bark.y - layout.bark.h);
  set('--ph-bark-w', layout.bark.w);
  set('--ph-bark-talk-bottom', height - layout.dialogue.y + PHONE.gap);
  set('--ph-meter-x', layout.meter.x);
  set('--ph-meter-y', layout.meter.y);
  set('--ph-meter-w', layout.meter.w);
  set('--ph-banner-x', layout.banner.x);
  set('--ph-banner-y', layout.banner.y);
  set('--ph-banner-w', layout.banner.w);
  set('--ph-title-x', layout.title.x);
  set('--ph-title-y', layout.title.y);
  set('--ph-title-w', layout.title.w);
  hudRoot.classList.toggle('ph-title-on-meter', overlaps(layout.title, layout.meter));
  set('--ph-target-x', layout.target.x);
  set('--ph-target-y', layout.target.y);
  set('--ph-target-w', layout.target.w);
  const details: Rect | null = layout.details;
  target.toggleAttribute('data-ph-details', details !== null);
  hudRoot.classList.toggle('ph-details-on-invite', details !== null && overlaps(details, layout.invite));
  hudRoot.classList.toggle('ph-details-on-bark', details !== null && overlaps(details, layout.bark));
  target.toggleAttribute('data-ph-details-tight', details !== null && (overlaps(details, layout.toast) || overlaps(details, layout.hint)));
  if (details !== null) {
    set('--ph-details-x', details.x - layout.target.x);
    set('--ph-details-y', details.y - layout.target.y);
    set('--ph-details-w', details.w);
    set('--ph-details-bottom', details.y + details.h - layout.target.y);
    set('--ph-details-min', Math.min(details.h, PHONE.detailsMinHeight));
  }
  set('--ph-invite-x', layout.invite.x);
  set('--ph-invite-y', layout.invite.y);
  set('--ph-invite-w', layout.invite.w);
  hudRoot.classList.toggle('ph-invite-on-toast', layout.invite.y === layout.toast.y);
  hudRoot.classList.toggle('ph-bark-on-toast', layout.bark.y === layout.toast.y);
  const party: Rect | null = layout.party;
  hudRoot.classList.toggle('ph-no-party', party === null);
  if (party !== null) {
    set('--ph-party-x', party.x);
    set('--ph-party-y', party.y);
    set('--ph-party-w', party.w);
  }
  set('--ph-zone-w', layout.zone.w);
  set('--ph-dialogue-x', layout.dialogue.x);
  set('--ph-dialogue-bottom', height - layout.dialogue.y - layout.dialogue.h);
  set('--ph-dialogue-w', layout.dialogue.w);
  set('--ph-dialogue-h', layout.dialogue.h);
  set('--ph-hint-left', layout.hint.x - layout.xp.x);
  set('--ph-hint-right', layout.xp.x + layout.xp.w - layout.hint.x - layout.hint.w);
  set('--ph-hint-bottom', xpBottom - layout.hint.y - layout.hint.h);
  set('--ph-notice-left', layout.toast.x - layout.xp.x);
  set('--ph-notice-right', layout.xp.x + layout.xp.w - layout.toast.x - layout.toast.w);
  set('--ph-notice-bottom', xpBottom - layout.toast.y - layout.toast.h);
  set('--ph-rise-bottom', xpBottom - layout.hint.y);
  set('--ph-stick-x', layout.stick.x + layout.stick.w / 2);
  set('--ph-stick-y', layout.stick.y + layout.stick.h / 2);
  set('--ph-stick-hint-rise', Math.max(0, ...layout.flasks.map((flask: Rect): number => layout.stick.y - flask.y)));
}

function applyChatDock(target: HTMLElement, hudRoot: HTMLElement, dock: ChatDock | null, height: number): void {
  hudRoot.classList.toggle(CHAT_DOCK.className, dock !== null);
  hudRoot.classList.toggle('ph-chat-over', dock?.over === true);
  if (dock === null) return;
  const set = (name: string, value: number): void => target.style.setProperty(name, `${value.toFixed(1)}px`);
  set('--ph-chat-x', dock.sheet.x);
  set('--ph-chat-bottom', height - dock.sheet.y - dock.sheet.h);
  set('--ph-chat-w', dock.sheet.w);
  set('--ph-chat-h', dock.sheet.h);
  set('--ph-chat-chip-x', dock.chip.x - dock.sheet.x);
  set('--ph-chat-chip-y', dock.sheet.y + dock.sheet.h - dock.chip.y - dock.chip.h);
  set('--ph-chat-chip-w', dock.chip.w);
  set('--ph-chat-chip-h', dock.chip.h);
}

function applyPhoneEmotes(target: HTMLElement, hudRoot: HTMLElement, emotes: PhoneEmotes | null, height: number): void {
  hudRoot.classList.toggle('ph-no-emotes', emotes === null);
  if (emotes === null) return;
  const set = (name: string, value: number): void => target.style.setProperty(name, `${value.toFixed(1)}px`);
  hudRoot.classList.toggle('ph-emotes-down', emotes.opens === 'down');
  set('--ph-emote-x', emotes.button.x);
  set('--ph-emote-y', emotes.button.y);
  set('--ph-emote-size', emotes.button.w);
  set('--ph-emote-tray-x', emotes.tray.x);
  set('--ph-emote-tray-y', emotes.tray.y);
  set('--ph-emote-tray-bottom', height - emotes.tray.y - emotes.tray.h);
  set('--ph-emote-tray-w', emotes.tray.w);
}

const signature = (buttons: readonly TouchButton[]): string => buttons.map((button: TouchButton): string => `${button.kind}${button.slot}${button.kind === 'flask' || button.filled ? '' : '-'}`).join('|');

function retire(root: HTMLElement): void {
  root.removeAttribute(HUD_GATE.partAttribute);
  root.classList.remove('arriving');
  root.classList.add('leaving');
  root.addEventListener('transitionend', (event: TransitionEvent): void => {
    if (event.target === root && event.propertyName === 'opacity') root.remove();
  });
}

export function createTouchControls(setup: TouchSetup): TouchControls {
  const style: HTMLStyleElement = document.createElement('style');
  style.textContent = touchCss + touchStickCss + touchSheetCss + touchHeldCss + touchCornerCss + touchPointsCss + touchGlassCss + touchTitleCss + touchTextCss + touchCardsCss + touchEmotesCss;
  document.head.append(style);
  const { canvas, hudRoot, world, input } = setup;
  document.body.classList.add('touch');
  document.documentElement.style.setProperty('--tc-stick-r', `${TOUCH.stickRadius}px`);

  const layer: HTMLDivElement = el('div', 'tc', null);
  canvas.after(layer);
  const stick: HTMLDivElement = el('div', 'tc-stick', layer);
  const knob: HTMLElement = el('i', 'tc-knob', stick);
  const moveHint: HTMLElement = el('span', 'tc-stick-hint', stick);
  moveHint.textContent = t(TOUCH.moveHint);
  el('i', 'tc-stick-thumb', el('i', 'tc-stick-lesson', stick)).innerHTML = FINGER;
  const learnStore: KeyValueStore = createBrowserStore();
  stick.classList.toggle('intro', learnStore.read(TOUCH.moveLearnedKey) === null && !hasFought(world.player));
  const strides: StrideWatch = createStrideWatch();
  const learnedMove = (): void => {
    if (!stick.classList.contains('intro')) return;
    stick.classList.remove('intro');
    learnStore.write(TOUCH.moveLearnedKey, '1');
  };
  const actions: HTMLDivElement = el('div', 'tc-actions', layer);
  tagPart(actions, 'frame');

  const { menu, points }: TouchMenu = createTouchMenu(setup, (): void => reset());

  startRotateHint(hudRoot, stick);

  let views: ButtonView[] = [];
  let shownSignature: string = '';
  const tracks: Map<number, Track> = new Map<number, Track>();
  const presses = createButtonPresses();
  const { lifted } = presses;
  let repeat: number = 0;
  let moving: boolean = false;
  let stopPending: boolean = false;
  let pinch: number | null = null;

  const safeProbe: HTMLDivElement = el('div', SAFE_AREA.probeClass, layer);
  const place = (): void => {
    const width: number = hudRoot.clientWidth;
    const height: number = hudRoot.clientHeight;
    const skills: ButtonView[] = views.filter((view: ButtonView): boolean => view.spec.kind === 'skill');
    const flasks: ButtonView[] = views.filter((view: ButtonView): boolean => view.spec.kind === 'flask');
    const screen: PhoneScreen = { width, height, safe: readSafe(safeProbe) };
    const layout: PhoneLayout = phoneLayout(screen, { skills: skills.length, flasks: flasks.length, menu: menu.childElementCount });
    applyPhoneLayout(document.documentElement, hudRoot, layout, width, height);
    const dock: ChatDock | null = chatDock(screen, layout);
    applyChatDock(document.documentElement, hudRoot, dock, height);
    const emotes: PhoneEmotes | null = phoneEmotes(screen, layout, HIDEOUT_EMOTES.length, dock === null ? [] : [dock.chip, dock.sheet]);
    applyPhoneEmotes(document.documentElement, hudRoot, emotes, height);
    const covered = coveredByDetails(layout.details, dock, emotes);
    hudRoot.classList.toggle('ph-details-on-chip', covered.chip);
    hudRoot.classList.toggle('ph-details-on-sheet', covered.sheet);
    hudRoot.classList.toggle('ph-details-on-emotes', covered.emotes);
    for (const view of views) if (view.spec.kind === 'attack') placeRect(view.root, layout.attack);
    skills.forEach((view: ButtonView, index: number): void => placeRect(view.root, layout.skills[index]));
    flasks.forEach((view: ButtonView, index: number): void => placeRect(view.root, layout.flasks[index]));
  };
  const sized: ResizeObserver = new ResizeObserver(place);
  for (const measured of [hudRoot, safeProbe]) sized.observe(measured);

  let shownBar: readonly (string | null)[] = [];
  let arrived: ReadonlySet<string> = new Set<string>();
  const dress = (view: ButtonView, spec: TouchButton): void => {
    const icon: HTMLElement | null = view.root.querySelector('.tc-icon');
    if (icon === null || spec.kind === 'flask') return;
    const skill: SkillDef | undefined = spec.filled ? (world.player.skills[spec.slot] ?? undefined) : undefined;
    const drawn: string = skill?.icon ?? '';
    if ((icon.dataset['icon'] ?? '') !== drawn) {
      const next: HTMLElement = document.createElement('span');
      next.className = 'tc-icon arriving';
      next.dataset['icon'] = drawn;
      next.innerHTML = skill === undefined ? '' : iconSvg(skill.icon);
      icon.replaceWith(next);
    }
    if (arrived.has(world.player.bar[spec.slot] ?? '')) pulseClass(view.root, TOUCH_ARRIVAL.className, TOUCH_ARRIVAL.glowMs);
    view.root.classList.toggle('empty', skill === undefined);
    view.root.setAttribute('aria-label', skill?.name ?? t('Empty skill slot'));
  };

  const createButton = (spec: TouchButton): ButtonView => {
    const root: HTMLDivElement = el('div', `tc-btn ${spec.kind} arriving`, actions);
    root.setAttribute('role', 'button');
    const ringEl: HTMLElement = el('i', 'tc-cd', root);
    if (spec.kind !== 'flask') {
      el('span', 'tc-icon', root);
      return { spec, root, ring: ringEl, countdown: createSkillCountdown(root), vessel: null, turn: -1, dim: null };
    }
    const flask: FlaskState | undefined = world.player.flasks[spec.slot];
    const resource: FlaskResource | undefined = flask?.def.resource;
    if (resource !== undefined) tagPart(root, resource);
    root.setAttribute('aria-label', spec.label);
    return { spec, root, ring: ringEl, countdown: null, vessel: resource === undefined || flask === undefined ? null : createVessel(root, resource, false, readFlask(flask)), turn: -1, dim: null };
  };

  const buildButtons = (specs: readonly TouchButton[]): void => {
    for (const stale of actions.querySelectorAll('.tc-btn.leaving')) stale.remove();
    const shown: Map<string, ButtonView> = new Map<string, ButtonView>(views.map((view: ButtonView): [string, ButtonView] => [buttonKey(view.spec), view]));
    const before: string[] = [...shown.keys()];
    const plan: ButtonPlan = planButtons(before, specs);
    arrived = arrivedSkills(shownBar, world.player.bar);
    shownBar = [...world.player.bar];
    for (const dropped of plan.dropped) {
      const gone: ButtonView | undefined = shown.get(dropped);
      if (gone !== undefined) {
        presses.drop(gone.spec);
        retire(gone.root);
      }
    }
    views = specs.map((spec: TouchButton, index: number): ButtonView => {
      const kept: ButtonView | undefined = shown.get(buttonKey(spec));
      const view: ButtonView = kept === undefined ? createButton(spec) : { ...kept, spec, turn: -1, dim: null };
      view.root.dataset['index'] = String(index);
      dress(view, spec);
      return view;
    });
    const after: string[] = views.map((view: ButtonView): string => buttonKey(view.spec));
    for (const [id, track] of tracks) {
      if (track.kind !== 'button') continue;
      const index: number = movedIndex(before, after, track.index);
      if (index < 0) tracks.delete(id);
      else tracks.set(id, { kind: 'button', index });
    }
    place();
  };

  const buttonInputs: ButtonInputs = createButtonInputs();
  const refreshButtons = (): void => {
    if (hudRoot.classList.contains(TOUCH_ARRIVAL.coveredClass)) return;
    if (!buttonInputsChanged(buttonInputs, world.player, world.content.player.manaShows)) return;
    const view: HudView = hudView(world);
    const bar: SkillBarEntry[] = world.content.player.skillBar.slice(0, world.player.bar.length).map((entry: { readonly bindings: readonly string[] }, slot: number): SkillBarEntry => ({ bindings: entry.bindings, filled: view.slots.includes(slot) }));
    const specs: TouchButton[] = touchButtons(bar, INPUT.leftBinding, world.player.flasks.map((flask: FlaskState): FlaskEntry | null => (flask.def.resource === 'life' || manaShown(world) ? flask.def : null)));
    const next: string = `${signature(specs)}#${world.player.bar.join(',')}`;
    if (next === shownSignature) return;
    shownSignature = next;
    buildButtons(specs);
  };
  refreshButtons();

  const stickTrack = (): Extract<Track, { kind: 'stick' }> | null => {
    for (const track of tracks.values()) if (track.kind === 'stick') return track;
    return null;
  };
  const worldTracks = (): Extract<Track, { kind: 'world' }>[] => [...tracks.values()].filter((track: Track): track is Extract<Track, { kind: 'world' }> => track.kind === 'world');

  const restStick = (): void => {
    stick.style.transform = '';
    knob.style.transform = '';
    stick.classList.remove('on');
  };

  let worldPress: WorldPress | null = null;
  const cancelPress = (): void => {
    worldPress?.cancel();
    worldPress = null;
  };

  const release = (pointerId: number, x: number, y: number, cancelled: boolean): void => {
    const track: Track | undefined = tracks.get(pointerId);
    if (track === undefined) return;
    tracks.delete(pointerId);
    const now: number = performance.now();
    switch (track.kind) {
      case 'stick':
        if (!cancelled && world.dialogue === null && !track.moved && isTap(x - track.ox, y - track.oy, now - track.at)) input.tap(track.ox, track.oy);
        else if (moving) stopPending = true;
        moving = false;
        restStick();
        return;
      case 'world':
        if (pointerId === worldPress?.pointerId) {
          if (cancelled) worldPress.cancel();
          else worldPress.finish(x, y, now);
          worldPress = null;
        }
        if (worldTracks().length < 2) pinch = null;
        return;
      case 'button': {
        const view: ButtonView | undefined = views[track.index];
        if (view !== undefined && presses.release(view.spec, cancelled)) view.root.classList.remove('down');
        return;
      }
    }
  };

  layer.addEventListener('pointerdown', (event: PointerEvent): void => {
    event.preventDefault();
    const target: Element | null = event.target instanceof Element ? event.target.closest('.tc-btn') : null;
    const index: number = target instanceof HTMLElement ? Number(target.dataset['index']) : Number.NaN;
    const view: ButtonView | undefined = Number.isInteger(index) ? views[index] : undefined;
    if (view !== undefined) {
      view.root.classList.add('down');
      tracks.set(event.pointerId, { kind: 'button', index });
      presses.press(view.spec);
      return;
    }
    const now: number = performance.now();
    if (world.dialogue === null && startsStick(event.clientX, window.innerWidth, stickTrack() !== null, worldTracks().length)) {
      tracks.set(event.pointerId, { kind: 'stick', ox: event.clientX, oy: event.clientY, at: now, moved: false, reading: { x: 0, y: 0, magnitude: 0 } });
      stick.classList.add('on');
      const rect: DOMRect = layer.getBoundingClientRect();
      stick.style.transform = `translate(${(event.clientX - rect.left).toFixed(1)}px,${(event.clientY - rect.top).toFixed(1)}px)`;
      knob.style.transform = '';
      return;
    }
    for (const [id, track] of tracks) {
      if (track.kind !== 'stick' || !joinsPinch(track.moved, now - track.at)) continue;
      tracks.set(id, { kind: 'world', x: track.ox, y: track.oy });
      restStick();
    }
    tracks.set(event.pointerId, { kind: 'world', x: event.clientX, y: event.clientY });
    const fingers = worldTracks();
    const [a, b] = fingers;
    if (fingers.length === 1 && pinch === null) {
      worldPress = beginWorldPress(input, world, event.pointerId, event.clientX, event.clientY, now);
      if (world.dialogue === null) learnedMove();
    }
    if (fingers.length === 2 && a !== undefined && b !== undefined) {
      cancelPress();
      pinch = Math.hypot(a.x - b.x, a.y - b.y);
    }
  });

  layer.addEventListener('pointermove', (event: PointerEvent): void => {
    const track: Track | undefined = tracks.get(event.pointerId);
    if (track === undefined) return;
    if (track.kind === 'stick') {
      const dx: number = event.clientX - track.ox;
      const dy: number = event.clientY - track.oy;
      const knobAt: Vec2 = clampKnob(dx, dy);
      knob.style.transform = `translate(${knobAt.x.toFixed(1)}px,${knobAt.z.toFixed(1)}px)`;
      track.reading = readStick(dx, dy);
      if (track.reading.magnitude >= TOUCH.deadzone) {
        track.moved = true;
        learnedMove();
      }
      return;
    }
    if (track.kind !== 'world') return;
    track.x = event.clientX;
    track.y = event.clientY;
    const [a, b] = worldTracks();
    if (pinch === null || a === undefined || b === undefined) return;
    const spread: number = Math.hypot(a.x - b.x, a.y - b.y);
    setup.zoomBy(pinchWheelDelta(pinch, spread, setup.zoomStep));
    pinch = spread;
  });

  const lift = (event: PointerEvent): void => release(event.pointerId, event.clientX, event.clientY, event.type === 'pointercancel');
  layer.addEventListener('pointerup', lift);
  layer.addEventListener('pointercancel', lift);
  layer.addEventListener('contextmenu', (event: MouseEvent): void => event.preventDefault());

  const reset = (): void => {
    for (const view of views) view.root.classList.remove('down');
    presses.reset();
    tracks.clear();
    cancelPress();
    pinch = null;
    if (moving) stopPending = true;
    moving = false;
    restStick();
  };
  window.addEventListener('blur', reset);
  document.addEventListener('visibilitychange', (): void => {
    if (document.hidden) reset();
  });


  return {
    collect(dt: number): Command[] {
      const commands: Command[] = [];
      repeat -= dt;
      const tick: boolean = repeat <= 0;
      if (tick) repeat = TOUCH.repeatSeconds;
      const pressedNow = presses.take();
      if (worldPress !== null) {
        const finger = tracks.get(worldPress.pointerId);
        if (finger?.kind === 'world') worldPress.update(finger.x, finger.y, performance.now());
      }

      if (world.dialogue !== null) {
        if (views.some((view: ButtonView): boolean => view.spec.kind === 'attack' && pressedNow.has(buttonKey(view.spec)))) commands.push({ type: 'advance' });
        return commands;
      }

      const player = world.player;
      const flight = player.action;
      if (flight?.skill.press?.type === 'travel' && flight.slot !== null && lifted.delete(flight.slot)) commands.push({ type: 'hold', slot: flight.slot, down: false });
      const stickNow = stickTrack();
      const direction: Vec2 | null = stickNow === null ? null : stickDirection(stickNow.reading, setup.yaw);
      if (stopPending) {
        stopPending = false;
        commands.push({ type: 'stop' });
      }
      const move = stickMove(player.pos, direction, moving);
      if (move !== null) commands.push(move);
      moving = move?.type === 'walk';
      const cast = (slot: number, skill: SkillDef | null | undefined = player.skills[slot]): SkillCommand => {
        const press = skill?.press ?? null;
        if (glidesWith(press)) return { type: 'skill', slot, aim: glideAim(player.pos, direction), targetId: null };
        const facing: Vec2 = facingVector(player.facing);
        const ahead: Vec2 = press?.type === 'channel' && press.strafe === true ? facing : direction ?? facing;
        return aimedSkill(slot, player.pos, ahead, autoAimTarget(world.monsters, player.pos, ahead));
      };

      views.forEach((view: ButtonView): void => {
        const isFresh: boolean = pressedNow.has(buttonKey(view.spec));
        const isHeld: boolean = presses.held(view.spec);
        if (view.spec.kind !== 'flask' && !view.spec.filled) return;
        if (isFresh && view.spec.kind !== 'flask') presses.hold(view.spec, commands);
        switch (view.spec.kind) {
          case 'attack':
            if (isFresh || (isHeld && tick && player.skills[view.spec.slot]?.press === null)) commands.push(cast(view.spec.slot));
            return;
          case 'skill': {
            const skill: SkillDef | undefined = player.skills[view.spec.slot] ?? undefined;
            const ready: boolean = readyToRepeat(player, skill);
            if (isFresh || (isHeld && tick && ready)) commands.push(cast(view.spec.slot));
            return;
          }
          case 'flask': {
            if (!isFresh) return;
            commands.push({ type: 'flask', slot: view.spec.slot });
            const flask: FlaskState | undefined = player.flasks[view.spec.slot];
            if (flask !== undefined && flaskGauge(readFlask(flask)).empty) view.vessel?.refuse();
            return;
          }
        }
      });
      for (const slot of lifted) commands.push({ type: 'hold', slot, down: false });
      lifted.clear();
      const holding = player.action;
      if (holding !== null && holding.slot !== null && holding.skill.press !== null && views.some((view: ButtonView): boolean => view.spec.kind !== 'flask' && view.spec.slot === holding.slot && presses.held(view.spec))) {
        commands.push({ type: 'steer', aim: cast(holding.slot, holding.skill).aim });
      }
      return commands;
    },
    update(): void {
      if (stick.classList.contains('intro') && (hasFought(world.player) || strides.step(world.player.pos, world.player.moving))) learnedMove();
      refreshButtons();
      const talking: boolean = world.dialogue !== null;
      if (talking !== document.body.classList.contains(TOUCH.talkingClass)) document.body.classList.toggle(TOUCH.talkingClass, talking);
      const player = world.player;
      const stopped: boolean = player.alive && cannotStep(player);
      if (stick.classList.contains(TOUCH.heldClass) !== stopped) stick.classList.toggle(TOUCH.heldClass, stopped);
      paintTouchButtons(world, views);
      points.show(player.skillPoints);
    },
  };
}
