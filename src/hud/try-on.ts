import { ITEM_SLOTS, type ItemSlot } from '../../sim/content/types.ts';
import { itemName, rarityOf, slotName } from '../../sim/items.ts';
import { t } from '../../sim/text/translate.ts';
import type { ItemInstance } from '../../sim/world/types.ts';
import { warnInConsole } from '../backend/console-log.ts';
import { dragTurn, pressTurn, releaseTurn, RESTING_TURN, settleRate, settleTurn, turnAngle, type FigureTurn } from '../profile/figure-turn.ts';
import { createCloseButton } from './close-button.ts';
import { createChartWatch, type ChartWatch } from './chart-watch.ts';
import type { HudContext } from './context.ts';
import { el, label, replay, setAttr, setClass, setText } from './dom.ts';
import { iconSvg } from './icons.ts';
import { overlayZ } from './overlay-table.ts';
import { gearOptions, gearSession, trySlot } from './try-on-gear.ts';
import type { GearStudio, GearTrial, GearView } from './try-on-gear.ts';

const FITTING = {
  step: Math.PI / 6, lead: 0.42, settleMs: 460, maxDt: 0.08, idleFrame: 1 / 30,
  zoomRate: 14, settled: 0.001, degrees: 180 / Math.PI, circle: 360,
} as const;

export interface TryOn {
  readonly watch: ChartWatch;
  available(item: ItemInstance): boolean;
  open(item?: ItemInstance): void;
  shown(): boolean;
  close(): boolean;
  refresh(): void;
  update(dt: number): void;
}

function button(parent: HTMLElement, style: string, text: string, click: () => void): HTMLButtonElement {
  const node = el('button', style, parent);
  node.type = 'button';
  node.textContent = text;
  node.addEventListener('click', click);
  return node;
}

interface Choice {
  readonly button: HTMLButtonElement;
  show(label: string, piece: ItemInstance | null): void;
}

function choice(parent: HTMLElement, context: HudContext, choose: () => void): Choice {
  const node = button(parent, 'try-choice', '', choose);
  const icon = el('span', 'try-icon', node);
  const group = el('span', 'try-word', node);
  const line = el('span', 'try-caption', group);
  const title = el('span', 'try-name', group);
  return {
    button: node,
    show(caption: string, piece: ItemInstance | null): void {
      const content = context.api.world.content;
      const image: string | null = piece === null ? null : context.api.itemImage(piece);
      if (image === null) icon.innerHTML = iconSvg(piece === null ? 'bust' : content.itemBases.get(piece.base)?.icon ?? 'armour');
      else {
        icon.replaceChildren();
        const art = el('img', 'try-picture', icon);
        art.alt = '';
        art.draggable = false;
        art.src = image;
      }
      node.style.setProperty('--try-rarity', piece === null ? 'var(--text-dim)' : rarityOf(content, piece).color);
      setText(line, caption, true);
      setText(title, piece === null ? t('Empty slot') : itemName(content, piece), true);
    },
  };
}

export function turnGear(turn: FigureTurn, now: number, change: number, reduced: boolean): FigureTurn {
  const from: number = turnAngle(turn, now);
  if (reduced) return { kind: 'rest', angle: from + change };
  const rate: number = settleRate(FITTING.settleMs);
  return { kind: 'coast', from, at: now, rate, speed: change * rate };
}

export function createTryOn(root: HTMLElement, equipRow: HTMLElement, context: HudContext, studio: GearStudio, prepare: () => void): TryOn {
  const { world, overlays } = context.api;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const launch = button(equipRow, 'try-launch', t('Try on'), (): void => open());
  const mark = el('span', 'try-mark', null);
  mark.innerHTML = iconSvg('bust');
  launch.prepend(mark);
  launch.setAttribute('aria-haspopup', 'dialog');
  const layer = el('div', 'try-layer', root);
  layer.style.zIndex = String(overlayZ('chart'));
  layer.inert = true;
  const pane = el('section', 'try-pane', layer);
  pane.setAttribute('role', 'dialog');
  pane.setAttribute('aria-label', t('Try on'));
  pane.setAttribute('aria-modal', 'true');
  const stage = el('div', 'try-stage', pane);
  const watch: ChartWatch = createChartWatch();
  stage.append(watch.element);
  const canvas = el('canvas', 'try-figure', stage);
  canvas.draggable = false;
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'slider');
  canvas.setAttribute('aria-label', t('Rotate hero'));
  canvas.setAttribute('aria-keyshortcuts', 'ArrowLeft ArrowRight ArrowUp ArrowDown Home Enter Space');
  canvas.setAttribute('aria-valuemin', '0');
  canvas.setAttribute('aria-valuenow', '0');
  canvas.setAttribute('aria-valuemax', String(FITTING.circle));
  const status = label('try-status', '', stage);
  status.setAttribute('role', 'status');
  const retry = button(stage, 'try-retry', t('Retry'), (): void => select(index));
  const spin = el('div', 'try-spin', stage);
  const left = button(spin, 'try-turn', '↶', (): void => rotate(-FITTING.step));
  left.setAttribute('aria-label', t('Turn left'));
  const detail = button(spin, 'try-detail', t('Close-up'), (): void => zoom(!near));
  const right = button(spin, 'try-turn', '↷', (): void => rotate(FITTING.step));
  right.setAttribute('aria-label', t('Turn right'));
  const side = el('div', 'try-side', pane);
  const heading = el('div', 'try-heading', side);
  label('try-title', t('Try on'), heading);
  const info = label('try-info', '', heading);
  info.setAttribute('aria-live', 'polite');
  const choices = el('div', 'try-choices', side);
  const current = choice(choices, context, (): void => compare(true));
  const alternate = choice(choices, context, (): void => compare(false));
  const strip = el('div', 'try-browse', side);
  const previous = button(strip, 'try-prev', '‹', (): void => browse(-1));
  previous.setAttribute('aria-label', t('Previous item'));
  const count = label('try-count', '', strip);
  const next = button(strip, 'try-next', '›', (): void => browse(1));
  next.setAttribute('aria-label', t('Next item'));
  label('try-hint', context.api.touch ? t('Drag to turn') : t('Drag or use ← → to turn'), side);
  const dismiss = createCloseButton(pane, t('Try on'), (): void => { close(); });
  let options: GearTrial[] = [];
  let index: number = 0;
  let active: GearView | null = null;
  let turn: FigureTurn = RESTING_TURN;
  let pointer: number | null = null;
  let width: number = 0;
  let near: boolean = false;
  let level: number = 0;
  let worn: boolean = false;
  let elapsed: number = 0;
  let dirty: boolean = false;
  let lastAngle: number = 0;
  let previousHero: string | null = null;
  let previousLook = world.player.appearance;

  const failed = (reason: unknown): void => {
    active = null;
    session.close();
    setClass(stage, 'ready', false);
    setText(status, t('Preview unavailable'), true);
    retry.hidden = false;
    warnInConsole(`A gear preview failed: ${String(reason)}`);
  };
  const session = gearSession(studio, (view: GearView | null): void => {
    if (view === null) {
      failed('missing model');
      return;
    }
    active = view;
    dirty = true;
  }, failed);

  const zoom = (on: boolean): void => {
    near = on;
    setAttr(detail, 'aria-pressed', String(on));
    setText(detail, on ? t('Full view') : t('Close-up'), true);
    dirty = true;
  };
  const compare = (showWorn: boolean): void => {
    worn = showWorn;
    setAttr(current.button, 'aria-pressed', String(worn));
    setAttr(alternate.button, 'aria-pressed', String(!worn));
    dirty = true;
  };
  const rotate = (amount: number): void => {
    if (pointer !== null) return;
    turn = turnGear(turn, performance.now(), amount, reduced.matches);
    dirty = true;
  };
  const shown = (): boolean => options.length > 0;
  const endDrag = (): void => {
    const held: number | null = pointer;
    pointer = null;
    if (held !== null && canvas.hasPointerCapture(held)) canvas.releasePointerCapture(held);
    setClass(canvas, 'held', false);
  };
  const close = (): boolean => {
    if (!shown()) return false;
    options = [];
    endDrag();
    session.close();
    active = null;
    layer.inert = true;
    layer.classList.remove('open');
    setAttr(launch, 'aria-expanded', 'false');
    if (overlays.shown('inventory') && !overlays.shown('pause')) launch.focus({ preventScroll: true });
    return true;
  };
  const select = (at: number): void => {
    const trial = options[at];
    if (trial === undefined) return;
    index = at;
    active = null;
    elapsed = 0;
    setClass(stage, 'ready', false);
    retry.hidden = true;
    setText(status, t('Loading…'), true);
    setText(info, t('{slot} · Level {level}', { slot: slotName(trial.slot), level: trial.item.level }), true);
    setText(count, t('{index} of {count}', { index: at + 1, count: options.length }), true);
    previous.disabled = options.length < 2;
    next.disabled = previous.disabled;
    current.show(t('Worn'), trial.equipped[trial.slot]);
    alternate.show(trial.wearing ? t('Without') : t('In your bag'), trial.alternative[trial.slot]);
    compare(trial.wearing);
    session.select(trial);
  };
  const browse = (direction: number): void => {
    if (options.length > 1) select((index + direction + options.length) % options.length);
  };
  const open = (item?: ItemInstance): void => {
    const available = gearOptions(world);
    const at: number = item === undefined ? 0 : available.findIndex((trial: GearTrial): boolean => trial.item.uid === item.uid);
    if (available[at] === undefined) return;
    prepare();
    options = available;
    previousHero = world.player.hero;
    previousLook = world.player.appearance;
    layer.inert = false;
    layer.classList.add('open');
    setAttr(launch, 'aria-expanded', 'true');
    turn = reduced.matches ? RESTING_TURN : turnGear({ kind: 'rest', angle: -FITTING.lead }, performance.now(), FITTING.lead, false);
    level = 0;
    zoom(false);
    select(at);
    canvas.focus({ preventScroll: true });
  };

  canvas.addEventListener('pointerdown', (event: PointerEvent): void => {
    if (pointer !== null || event.button !== 0) return;
    event.preventDefault();
    pointer = event.pointerId;
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture(pointer);
    width = canvas.getBoundingClientRect().width;
    turn = pressTurn(turn, event.clientX, event.timeStamp);
    setClass(canvas, 'held', true);
  });
  canvas.addEventListener('pointermove', (event: PointerEvent): void => {
    if (pointer !== event.pointerId) return;
    turn = dragTurn(turn, event.clientX, event.timeStamp, width);
  });
  const release = (event: PointerEvent): void => {
    if (pointer !== event.pointerId) return;
    turn = releaseTurn(turn, event.timeStamp, reduced.matches || event.type !== 'pointerup' ? 0 : FITTING.settleMs);
    endDrag();
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('lostpointercapture', release);
  canvas.addEventListener('pointercancel', release);
  layer.addEventListener('click', (event: MouseEvent): void => {
    if (event.target === layer) close();
  });
  layer.addEventListener('keydown', (event: KeyboardEvent): void => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    switch (event.key) {
      case 'ArrowLeft': rotate(-FITTING.step); break;
      case 'ArrowRight': rotate(FITTING.step); break;
      case 'ArrowUp': if (!event.repeat) browse(-1); break;
      case 'ArrowDown': if (!event.repeat) browse(1); break;
      case 'Home': turn = RESTING_TURN; dirty = true; break;
      case 'Escape': close(); break;
      case 'Tab':
        if (event.shiftKey && event.target === canvas) dismiss.focus();
        else if (!event.shiftKey && event.target === dismiss) canvas.focus();
        else return;
        break;
      case ' ':
      case 'Enter':
        if (event.target !== canvas) {
          event.stopPropagation();
          return;
        }
        if (!event.repeat) compare(!worn);
        break;
      default: return;
    }
    event.preventDefault();
    event.stopPropagation();
  });
  overlays.subscribe((): void => {
    if (!overlays.shown('inventory') || overlays.shown('pause') || overlays.shown('death')) close();
  });

  return {
    shown, close, open, watch,
    available: (item: ItemInstance): boolean => trySlot(world, item) !== null,
    refresh(): void {
      launch.hidden = !world.player.inventory.some((item: ItemInstance | null): boolean => trySlot(world, item) !== null) && !ITEM_SLOTS.some((slot: ItemSlot): boolean => trySlot(world, world.player.equipped[slot]) !== null);
      const held = options[index];
      if (held === undefined) return;
      const nextOptions = gearOptions(world);
      const at = nextOptions.findIndex((trial: GearTrial): boolean => trial.item.uid === held.item.uid);
      const selected = nextOptions[at];
      if (selected === undefined) {
        close();
        return;
      }
      const changed = world.player.hero !== previousHero || world.player.appearance !== previousLook || selected.item.base !== held.item.base || ITEM_SLOTS.some((slot: ItemSlot): boolean => held.equipped[slot]?.base !== selected.equipped[slot]?.base || held.equipped[slot]?.uid !== selected.equipped[slot]?.uid);
      const sizeChanged = options.length !== nextOptions.length;
      previousHero = world.player.hero;
      previousLook = world.player.appearance;
      options = nextOptions;
      if (changed || at !== index || sizeChanged) select(at);
    },
    update(dt: number): void {
      if (active === null) return;
      elapsed += Math.min(dt, FITTING.maxDt);
      const now = performance.now();
      const still: boolean = reduced.matches;
      turn = still && turn.kind === 'coast' ? { kind: 'rest', angle: turnAngle(turn, now) } : settleTurn(turn, now);
      const angle = turnAngle(turn, now);
      const target = Number(near);
      const needsChange = dirty || level !== target || lastAngle !== angle;
      if (!needsChange && (still || elapsed < FITTING.idleFrame)) return;
      level = still || Math.abs(target - level) < FITTING.settled ? target : target + (level - target) * Math.exp(-FITTING.zoomRate * elapsed);
      try {
        if (!active.draw(still ? 0 : elapsed, canvas, { worn, angle, detail: level })) {
          failed('no canvas');
          return;
        }
        if (setClass(stage, 'ready', true)) {
          setText(status, '', false);
          if (!still) replay(canvas, 'tick');
        }
        if (lastAngle !== angle || dirty) {
          const degrees = Math.round(angle * FITTING.degrees) % FITTING.circle;
          setAttr(canvas, 'aria-valuenow', String((degrees + FITTING.circle) % FITTING.circle));
        }
        dirty = false;
        elapsed = 0;
        lastAngle = angle;
      } catch (reason) {
        failed(reason);
      }
    },
  };
}
