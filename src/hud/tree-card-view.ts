import type { SkillTreeNodeDef, WeaponGroup } from '../../sim/content/types.ts';
import type { PlayerState } from '../../sim/world/types.ts';
import { wornVariants } from '../../sim/powers.ts';
import { refundBlock, refundCost, refundState } from '../../sim/progression.ts';
import type { ChartChange } from '../../sim/progression.ts';
import { t, tn } from '../../sim/text/translate.ts';
import { slotAction } from '../settings/bindings.ts';
import { abilityCard } from './chart-ability.ts';
import type { AbilityCard } from './chart-ability.ts';
import { placeTint } from './chart-model.ts';
import { kindWord } from './chart-parts.ts';
import { createChangeSegment } from './change-segment.ts';
import type { ChangeSegment } from './change-segment.ts';
import type { HudContext } from './context.ts';
import { el, label, labelWhen, replay, retrigger, setText } from './dom.ts';
import { placePreview } from './gear-focus.ts';
import { leaveCard } from './leaving-card.ts';
import { placeOff } from './place-off.ts';
import type { PlaceOff } from './place-off.ts';
import { changesShape, placeChanges } from './skill-changes.ts';
import type { SkillChanges } from './skill-changes.ts';
import { cardNode, CLOSED_CARD, glidesFrom, HIDDEN_PRESENCE, stepCard, stepPresence, viewIsMoving } from './tree-card.ts';
import { placeArt } from './tree-art/index.ts';
import type { CardEvent, CardPresence, CardState, CardWish } from './tree-card.ts';
import type { CardSize } from './tree-nodes.ts';
import type { PreviewSlot } from './tree-preview.ts';
import { studyPoint, type SkillStudy } from './skill-study.ts';
import { valueRows } from './skill-theatre.ts';
import { cardAct, createTakeGuard } from './tree-press.ts';
import type { CardAct, TakeGuard } from './tree-press.ts';
import { lockedLine, statusLine, takenLine, TREE_NODE_COST, treeNodeStatus } from './tree-status.ts';
import type { TreeNodeStatus } from './tree-status.ts';
import { familyRow, needLine, placeFamily, placeWeaponLine } from './weapon-family.ts';
import { masteryLine, placeHome, specialtyLine } from './tree-specialty.ts';

export const CARD_TURN = {
  past: 'chart-card-past',
  crossGapMs: 230,
  fits: 'fits',
  from: '--card-from',
  to: '--card-to',
} as const;

export function settledHeight(card: number, body: number, target: number | null): number {
  return target === null ? card : card - body + target;
}

export interface NodeView {
  readonly def: SkillTreeNodeDef;
  readonly button: HTMLButtonElement;
}

export function bindNodes(nodes: readonly SkillTreeNodeDef[], socket: (def: SkillTreeNodeDef) => HTMLButtonElement, focus: (id: string) => void, press: (view: NodeView) => void, takeBack: (view: NodeView) => void): NodeView[] {
  return nodes.map((def: SkillTreeNodeDef): NodeView => {
    const view: NodeView = { def, button: socket(def) };
    bindNode(view, focus, press, takeBack);
    return view;
  });
}

function bindNode(view: NodeView, focus: (id: string) => void, press: (view: NodeView) => void, takeBack: (view: NodeView) => void): void {
  const { button, def } = view;
  button.addEventListener('focus', (): void => {
    if (button.matches(':focus-visible')) focus(def.id);
  });
  button.addEventListener('click', (): void => press(view));
  button.addEventListener('contextmenu', (event: MouseEvent): void => {
    event.preventDefault();
    takeBack(view);
  });
}

export interface ChartCard {
  readonly element: HTMLDivElement;
  send(event: CardEvent): void;
  hover(node: string | null): void;
  fill(): void;
  tick(): void;
  moved(): void;
  touch(now: number): void;
  moving(now: number): boolean;
  pinned(): string | null;
  isOpen(): boolean;
  shown(): string | null;
  preview(): PreviewSlot | null;
  size(): CardSize;
  measure(): void;
  giveBack(id: string, denied: HTMLElement): void;
}

export function createChartCard(viewport: HTMLElement, context: HudContext, nodeOf: (id: string) => NodeView | null, route: (id: string | null) => number, reposition: () => void, take: (id: string) => void): ChartCard {
  const content = context.api.world.content;
  const card: HTMLDivElement = el('div', 'chart-card', viewport);
  const cardBody: HTMLDivElement = el('div', 'chart-card-body', card);
  const action: HTMLButtonElement = el('button', 'chart-action', card);
  action.type = 'button';
  card.classList.toggle('touch', context.api.touch);

  const player = (): PlayerState => context.api.world.player;
  const statusOf = (node: SkillTreeNodeDef): TreeNodeStatus => treeNodeStatus(content, player().allocated, player().skillPoints, node);
  const goldFor = (count: number): number => refundCost(content, player().level, count);

  let cardState: CardState = CLOSED_CARD;
  let presence: CardPresence = HIDDEN_PRESENCE;
  let hiddenAt: number = Number.NEGATIVE_INFINITY;
  let movedAt: number = Number.NEGATIVE_INFINITY;
  let shownCard: string = '';
  let previewSlot: PreviewSlot | null = null;
  let segments: readonly ChangeSegment[] = [];
  let pinnedButton: HTMLButtonElement | null = null;
  let cardSize: CardSize = { width: 0, height: 0 };
  const guard: TakeGuard = createTakeGuard((): number => performance.now());
  const cardView = (): NodeView | null => {
    return presence.node === null ? null : nodeOf(presence.node);
  };
  const wish = (): CardWish => ({ now: performance.now(), open: cardState.open, wanted: cardNode(cardState), movedAt });
  let growingTo: number = 0;
  const measureCard = (): void => {
    cardSize = { width: card.offsetWidth, height: settledHeight(card.offsetHeight, cardBody.offsetHeight, cardBody.classList.contains(CARD_TURN.fits) ? growingTo : null) };
  };
  const turnTo = (body: HTMLElement, turned: boolean): void => {
    const was: number = cardBody.offsetHeight;
    const past: HTMLElement | null = turned ? leaveCard(card, cardBody.firstElementChild, cardBody, CARD_TURN.past) : null;
    cardBody.classList.remove(CARD_TURN.fits);
    cardBody.replaceChildren(body, ...(past === null ? [] : [past]));
    measureCard();
    if (past === null) return;
    growingTo = cardBody.offsetHeight;
    cardBody.style.setProperty(CARD_TURN.from, `${was}px`);
    cardBody.style.setProperty(CARD_TURN.to, `${growingTo}px`);
    replay(cardBody, CARD_TURN.fits);
  };

  const costLine = (node: SkillTreeNodeDef, status: TreeNodeStatus, steps: number): string => {
    if (status.kind === 'allocated') return takenLine(refundBlock(content, player().allocated, node.id));
    if (status.kind === 'available') return tn('{line} · {count} point', '{line} · {count} points', TREE_NODE_COST, { line: statusLine(status, context.api.touch) });
    if (status.kind === 'no_points') return tn('Needs {count} point · you have none', 'Needs {count} points · you have none', TREE_NODE_COST);
    return lockedLine(status, steps, context.api.touch);
  };

  const slotWords = (cost: string, slot: number | null): string => {
    if (slot === null) return t('{cost} · bar full', { cost });
    return context.api.touch ? t('{cost} · slot {slot}', { cost, slot: slot + 1 }) : t('{cost} · on {key}', { cost, key: context.api.settings.keys().labelOf(slotAction(slot)) });
  };

  const fillCard = (): void => {
    const before: CardPresence = presence;
    const asked: CardWish = wish();
    presence = stepPresence(before, asked);
    const view: NodeView | null = cardView();
    if (before.visible && !presence.visible) hiddenAt = asked.now;
    card.classList.toggle('gliding', glidesFrom(before, hiddenAt, asked.now, asked.movedAt));
    card.classList.toggle('visible', presence.visible);
    const steps: number = route(asked.wanted);
    if (view === null || !presence.visible) {
      if (view === null) shownCard = '';
      return;
    }
    const node: SkillTreeNodeDef = view.def;
    const status: TreeNodeStatus = statusOf(node);
    const refund: ChartChange = refundState(content, player(), node.id);
    const refundable: boolean = status.kind === 'allocated' && refund !== 'not_allowed';
    const ability: AbilityCard | null = abilityCard(content, node, player().bar, player());
    const off: PlaceOff | null = placeOff(content, node, player().equipped);
    const changes: readonly SkillChanges[] = placeChanges(content, player(), node);
    card.classList.toggle('choosing', changes.length > 0 && cardState.pinned === node.id);
    const preview = off === null && (status.kind === 'available' || status.kind === 'no_points') ? placePreview(context.api, node.id) : null;
    const cardKey: string = `${preview ?? ''}:${node.id}:${steps}:${status.kind}:${refundable ? goldFor(1) : -1}:${player().skillPoints}:${ability?.slot ?? -1}:${ability?.cost ?? ''}:${off?.holding ?? ''}:${changesShape(changes)}`;
    card.style.setProperty('--tint', placeTint(content, node));
    const act: CardAct = cardAct(status.kind, refundable, context.api.touch);
    const stays: boolean = before.visible && before.node === presence.node;
    action.classList.toggle('shown', act !== 'none');
    action.classList.toggle('take', act === 'take');
    if (act === 'take') setText(action, tn('Take · {count} point', 'Take · {count} points', TREE_NODE_COST), stays);
    if (act === 'give_back') setText(action, context.api.touch ? t('Give back · {gold} gold', { gold: goldFor(1) }) : t('Right-click to give back · {gold} gold', { gold: goldFor(1) }), stays);
    action.classList.toggle('short', refundable && refund === 'no_gold');
    if (cardKey === shownCard) {
      changes.forEach((entry: SkillChanges, index: number): void => segments[index]?.refresh(entry));
      measureCard();
      reposition();
      return;
    }
    shownCard = cardKey;
    card.classList.remove('deny');
    const body: HTMLDivElement = el('div', before.visible ? 'chart-card-inner refill' : 'chart-card-inner', null);
    label('chart-card-path', t('{home} · {kind}', { home: placeHome(content, node), kind: kindWord(node) }), body);
    labelWhen('tree-tip-specialty', specialtyLine(content, node), body);
    const family: WeaponGroup | null = placeFamily(content, node);
    if (family !== null) familyRow(family, off === null ? 'chart-card-family' : 'chart-card-family unheld', needLine(family), body);
    else if (node.weapon !== null) label('chart-card-family', placeWeaponLine(content, node), body);
    label('tree-tip-name', node.name, body);
    const study: SkillStudy = studyPoint(context.api.world, node);
    const playable: boolean = context.api.skillPreview !== undefined && study.after !== null;
    card.classList.toggle('playable', playable);
    const slot: PreviewSlot | null = playable ? { node, element: el('div', 'chart-preview', body), form: null, study } : null;
    if (slot !== null) {
      const art: string | null = placeArt(content, node);
      if (art !== null) slot.element.style.setProperty('--skill-art', art);
    }
    previewSlot = slot;
    if (ability !== null) label('chart-card-tags', ability.tags, body);
    label('tree-tip-effect', node.description, body);
    if (study.example === true) label('tree-tip-off', t('Form example · Your current build overrides this change'), body);
    else if (study.values.length > 0) valueRows(el('div', 'study-values', body), study.values);
    labelWhen('tree-tip-capstone', preview, body);
    labelWhen('tree-tip-capstone', masteryLine(content, node, player().allocated), body);
    for (const dropped of off?.lines ?? []) label('tree-tip-off', dropped, body);
    if (ability !== null) label('chart-card-cost', slotWords(ability.cost, ability.slot), body);
    segments = changes.map((entry: SkillChanges): ChangeSegment => createChangeSegment(body, entry, (skill: string, becomes: string): void => {
      if (slot !== null) slot.form = becomes;
      context.api.send({ type: 'choose_change', skill, becomes });
    }, (form: string | null): void => {
      if (slot !== null) slot.form = form;
    }));
    if (slot !== null && changes.length > 1) {
      const worn = wornVariants(content, player().equipped);
      const group: SkillChanges | undefined = changes.find((entry): boolean => worn.some((variant): boolean => variant.becomes === entry.skill)) ?? changes[0];
      slot.form = group?.choices.find((option): boolean => option.lit)?.becomes ?? null;
    }
    labelWhen(`tree-tip-status ${status.kind}`, act === 'take' ? null : costLine(node, status, steps), body);
    if (off !== null) label('tree-tip-off-need', off.need, body);
    if (off !== null) label('tree-tip-holding', off.holding, body);
    turnTo(body, before.visible);
    reposition();
  };

  let leaveAt: number | null = null;
  card.addEventListener('pointerenter', (): void => { leaveAt = null; });
  const tickCard = (): void => {
    if (leaveAt !== null && performance.now() >= leaveAt) sendCard({ type: 'point', node: null });
    const next: CardPresence = stepPresence(presence, wish());
    if (next.node !== presence.node || next.visible !== presence.visible) fillCard();
    else presence = next;
  };

  const sendCard = (event: CardEvent): void => {
    leaveAt = null;
    const next: CardState = stepCard(cardState, event);
    if (event.type === 'point' && next === cardState) return;
    cardState = next;
    const pinned: HTMLButtonElement | null = cardState.pinned === null ? null : (nodeOf(cardState.pinned)?.button ?? null);
    if (pinned !== pinnedButton) {
      pinnedButton?.classList.remove('selected');
      pinned?.classList.add('selected');
      pinnedButton = pinned;
    }
    fillCard();
  };
  action.addEventListener('transitionend', (): void => {
    measureCard();
    reposition();
  });

  const giveBack = (id: string, denied: HTMLElement): void => {
    const state: ChartChange = refundState(content, player(), id);
    if (state === 'no_gold') for (const shown of new Set<HTMLElement>([denied, action])) retrigger(shown, 'deny');
    else if (state !== 'not_allowed') context.api.send({ type: 'refund', node: id });
  };
  action.addEventListener('click', (event: MouseEvent): void => {
    event.stopPropagation();
    const view: NodeView | null = cardView();
    if (view === null || !presence.visible || guard.settling(view.def.id)) return;
    if (cardAct(statusOf(view.def).kind, true, context.api.touch) !== 'take') {
      giveBack(view.def.id, action);
      return;
    }
    guard.took(view.def.id);
    take(view.def.id);
  });

  return {
    element: card,
    send: sendCard,
    hover(node: string | null): void {
      if (node === null && presence.visible && previewSlot !== null) leaveAt ??= performance.now() + CARD_TURN.crossGapMs;
      else sendCard({ type: 'point', node });
    },
    fill: fillCard,
    tick: tickCard,
    moved(): void {
      movedAt = performance.now();
      tickCard();
    },
    touch(now: number): void {
      movedAt = now;
    },
    moving(now: number): boolean {
      return viewIsMoving(now, movedAt);
    },
    pinned(): string | null {
      return cardState.pinned;
    },
    isOpen(): boolean {
      return cardState.open;
    },
    shown(): string | null {
      return cardView() !== null && presence.visible ? presence.node : null;
    },
    preview: (): PreviewSlot | null => presence.visible ? previewSlot : null,
    size(): CardSize {
      return cardSize;
    },
    measure: measureCard,
    giveBack,
  };
}
