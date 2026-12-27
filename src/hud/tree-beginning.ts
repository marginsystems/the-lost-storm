import type { ChartPath, Content, SkillTreeNodeDef, WeaponGroup } from '../../sim/content/types.ts';
import { isStartingPlace } from '../../sim/progression.ts';
import { t } from '../../sim/text/translate.ts';
import type { PlayerState } from '../../sim/world/types.ts';
import { heldGroup, weaponGroup } from '../../sim/weapons.ts';
import { el, label } from './dom.ts';
import { glide } from './glide.ts';
import { placeArt } from './tree-art/index.ts';
import { familyRow } from './weapon-family.ts';
import type { PreviewSlot } from './tree-preview.ts';
import { actionButton } from './preview-controls.ts';

export const TREE_BEGINNING = {
  ringWidth: 980,
  ringHeight: 640,
  rowHeight: 470,
  reachX: 0.31,
  reachY: 0.31,
  mostX: 480,
  mostY: 292,
  lower: 34,
  stepMs: 55,
  rowGap: 8,
  shown: 'shown',
  chartShown: 'beginning',
  calm: 'calm',
} as const;

export interface Beginning {
  readonly node: SkillTreeNodeDef;
  readonly path: ChartPath;
  readonly family: WeaponGroup | null;
  readonly suits: boolean;
}

export type BeginningLayout = 'ring' | 'column' | 'row';

export interface BeginningSpot {
  readonly x: number;
  readonly y: number;
}

const FULL_TURN: number = Math.PI * 2;

function clockwise(node: SkillTreeNodeDef): number {
  return (Math.atan2(node.column, -node.row) + FULL_TURN + Math.PI / 5) % FULL_TURN;
}

export function beginnings(content: Content, held: string | null): readonly Beginning[] {
  return content.skillTree
    .filter(isStartingPlace)
    .toSorted((a: SkillTreeNodeDef, b: SkillTreeNodeDef): number => clockwise(a) - clockwise(b))
    .flatMap((node: SkillTreeNodeDef): Beginning[] => {
      const path: ChartPath | undefined = content.chart.paths.find((entry: ChartPath): boolean => entry.id === node.path);
      if (path === undefined) return [];
      return [{ node, path, family: node.weapon === null ? null : weaponGroup(content, node.weapon), suits: node.weapon !== null && node.weapon === held }];
    });
}

export function skillWords(content: Content, node: SkillTreeNodeDef): string {
  const own: string | undefined = node.unlock === null ? undefined : content.skills.get(node.unlock)?.description;
  return own !== undefined && own.length < node.description.length ? own : node.description;
}

export function suitedFirst<Choice>(choices: readonly Choice[], suits: (choice: Choice) => boolean): readonly Choice[] {
  const first: number = Math.max(0, choices.findIndex(suits));
  return [...choices.slice(first), ...choices.slice(0, first)];
}

export interface BeginningArea {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export function beginningLayout(width: number, height: number): BeginningLayout {
  if (width >= TREE_BEGINNING.ringWidth && height >= TREE_BEGINNING.ringHeight) return 'ring';
  return height < TREE_BEGINNING.rowHeight ? 'row' : 'column';
}

export function beginningArea(chart: BeginningArea, firstRow: number): BeginningArea {
  if (beginningLayout(chart.width, chart.height) === 'ring') return chart;
  const top: number = Math.min(chart.top, firstRow);
  return { left: chart.left, top, width: chart.width, height: chart.top + chart.height - top };
}

export function beginningSpot(index: number, count: number, width: number, height: number): BeginningSpot {
  const turn: number = (index / Math.max(1, count)) * FULL_TURN - Math.PI / 2;
  return {
    x: width / 2 + Math.cos(turn) * Math.min(TREE_BEGINNING.mostX, width * TREE_BEGINNING.reachX),
    y: height / 2 + TREE_BEGINNING.lower + Math.sin(turn) * Math.min(TREE_BEGINNING.mostY, height * TREE_BEGINNING.reachY),
  };
}

export interface TreeBeginning {
  sync(player: PlayerState): SkillTreeNodeDef | null;
  preview(): PreviewSlot | null;
  reset(): void;
  leave(): void;
  back(): void;
  place(): void;
}

export interface BeginningHost {
  readonly panel: HTMLElement;
  readonly viewport: HTMLElement;
  readonly head: HTMLElement;
  readonly firstRow: HTMLElement;
}

interface Card {
  readonly choice: Beginning;
  readonly inset: PreviewSlot;
  readonly centre: PreviewSlot;
  readonly element: HTMLButtonElement;
  readonly spoke: HTMLElement;
  readonly suits: HTMLElement;
}

export function createTreeBeginning(host: BeginningHost, content: Content, choose: (id: string) => void, touchPreview: boolean = false, expand?: () => void): TreeBeginning {
  const { panel, viewport, firstRow } = host;
  const element: HTMLDivElement = el('div', 'tree-beginning', panel);
  const head: HTMLDivElement = el('div', 'tree-beginning-head', element);
  label('tree-beginning-title', t('Choose your first skill'), head);
  if (expand !== undefined) actionButton(head, 'study-launch', t('Preview'), expand);
  label('tree-beginning-line', t('Every path can be reached from every other. This is only your first step.'), head);
  const spokes: HTMLDivElement = el('div', 'tree-beginning-spokes', element);
  const stage: HTMLDivElement = el('div', 'tree-beginning-stage', element);
  const ring: HTMLDivElement = el('div', 'tree-beginning-cards', element);
  let open: boolean = false;
  let away: boolean = false;
  let chosen: boolean = false;
  let watching: Card | null = null;
  let armed: HTMLButtonElement | null = null;
  let layout: BeginningLayout = 'ring';
  const reset = (): void => {
    armed?.classList.remove('confirm');
    armed = null;
    watching = null;
  };

  const cards: readonly Card[] = beginnings(content, null).map((choice: Beginning, index: number): Card => {
    const { node, path, family } = choice;
    const card: HTMLButtonElement = el('button', 'tree-beginning-card', ring);
    card.type = 'button';
    card.style.setProperty('--tint', path.tint);
    card.style.setProperty('--wait', `${index * TREE_BEGINNING.stepMs}ms`);
    const face: HTMLDivElement = el('div', 'tree-beginning-face', card);
    const art: string | null = placeArt(content, node);
    if (art !== null) face.style.backgroundImage = art;
    const words: HTMLDivElement = el('div', 'tree-beginning-words', card);
    label('tree-beginning-skill', node.name, words);
    label('tree-beginning-about', skillWords(content, node), words);
    const foot: HTMLDivElement = el('div', 'tree-beginning-foot', words);
    label('tree-beginning-path', path.name, foot);
    if (family !== null) familyRow(family, 'tree-beginning-family', family.name, foot);
    const suits: HTMLDivElement = label('tree-beginning-suits', t('Suits the weapon in your hand'), card);
    if (touchPreview) label('tree-beginning-confirm', t('Tap again to choose'), card);
    const spoke: HTMLDivElement = el('div', 'tree-beginning-spoke', spokes);
    spoke.style.setProperty('--tint', path.tint);
    const entry: Card = { choice, element: card, spoke, suits, inset: { node, element: face, form: null }, centre: { node, element: stage, form: null } };
    const watch = (): void => {
      if (watching !== entry) reset();
      watching = entry;
    };
    card.addEventListener('pointerenter', (event: PointerEvent): void => {
      if (event.pointerType !== 'touch') watch();
    });
    card.addEventListener('focus', watch);
    card.addEventListener('click', (event: MouseEvent): void => {
      if (!open || chosen) return;
      if (touchPreview && event.detail > 0 && armed !== card) {
        watch();
        armed = card;
        card.classList.add('confirm');
        return;
      }
      chosen = true;
      card.classList.add('chosen');
      choose(node.id);
    });
    return entry;
  });
  let laid: readonly Card[] = cards;
  let held: string | null = null;
  const fits = ({ choice }: Card): boolean => choice.node.weapon !== null && choice.node.weapon === held;
  const place = (): void => {
    const chart: BeginningArea = { left: viewport.offsetLeft, top: viewport.offsetTop, width: viewport.offsetWidth, height: viewport.offsetHeight };
    const area: BeginningArea = beginningArea(chart, firstRow.offsetTop + firstRow.offsetHeight + TREE_BEGINNING.rowGap);
    const { width, height } = area;
    layout = beginningLayout(chart.width, chart.height);
    element.dataset['layout'] = layout;
    element.style.left = `${area.left}px`;
    element.style.top = `${area.top}px`;
    element.style.width = `${width}px`;
    element.style.height = `${height}px`;
    element.style.setProperty('--cover', `${chart.top - area.top}px`);
    for (const [index, card] of laid.entries()) {
      const spot: BeginningSpot = beginningSpot(index, laid.length, width, height);
      card.element.style.setProperty('--x', `${Math.round(spot.x)}px`);
      card.element.style.setProperty('--y', `${Math.round(spot.y)}px`);
      card.spoke.style.setProperty('--turn', `${Math.atan2(spot.y - height / 2, spot.x - width / 2).toFixed(4)}rad`);
      card.spoke.style.setProperty('--long', `${Math.round(Math.hypot(spot.x - width / 2, spot.y - height / 2))}px`);
    }
  };
  const lay = (): void => {
    for (const [index, card] of laid.entries()) {
      card.element.style.setProperty('--wait', `${index * TREE_BEGINNING.stepMs}ms`);
      ring.append(card.element);
    }
    place();
  };
  const arrange = (seen: boolean): void => {
    const next: readonly Card[] = suitedFirst(cards, fits);
    if (laid[0] === next[0]) return;
    laid = next;
    if (seen) glide(laid.map((card: Card): HTMLElement => card.element), lay);
    else lay();
  };
  const show = (): void => {
    const shown: boolean = open && !away;
    element.classList.toggle(TREE_BEGINNING.shown, shown);
    viewport.classList.toggle(TREE_BEGINNING.chartShown, shown);
    host.head.classList.toggle(TREE_BEGINNING.calm, shown);
    element.inert = !shown;
  };
  const leave = (): void => {
    if (!open || away) return;
    away = true;
    reset();
    show();
  };
  for (const type of ['pointerdown', 'pointermove', 'wheel'] as const) ring.addEventListener(type, (event: Event): void => event.stopPropagation(), { passive: true });
  ring.addEventListener('wheel', leave, { passive: true });
  show();

  return {
    reset,
    preview(): PreviewSlot | null {
      const current: Card | undefined = watching ?? laid[0];
      if (!open || away || chosen || current === undefined) return null;
      return layout === 'ring' ? current.centre : current.inset;
    },
    sync(player: PlayerState): SkillTreeNodeDef | null {
      const next: boolean = player.allocated.length === 0 && player.skillPoints > 0;
      held = heldGroup(content, player.equipped);
      for (const card of cards) {
        const suited: boolean = fits(card);
        card.element.classList.toggle('suits', suited);
        card.spoke.classList.toggle('suits', suited);
        card.suits.setAttribute('aria-hidden', String(!suited));
      }
      element.classList.toggle('advised', cards.some(fits));
      if (next && !open) {
        reset();
        chosen = false;
        away = false;
        for (const card of cards) card.element.classList.remove('chosen');
        arrange(false);
      } else if (next && !chosen && !away) arrange(true);
      const begun: SkillTreeNodeDef | null = open && chosen ? (cards.find((card: Card): boolean => player.allocated.includes(card.choice.node.id))?.choice.node ?? null) : null;
      open = next;
      show();
      return begun;
    },
    leave,
    back(): void {
      away = false;
      if (!chosen) arrange(false);
      show();
    },
    place,
  };
}
