import type { TemperPillar } from '../../sim/content/run-table-types.ts';
import { key, t } from '../../sim/text/translate.ts';
import type { HudContext } from './context.ts';
import { el, label, setClass, setText } from './dom.ts';
import type { TableView, TemperPillarRow } from './run-table-model.ts';
import type { VowList } from './run-vows.ts';
import { createVowList } from './run-vows.ts';
import { vowsWaiting } from './run-vows-model.ts';

const TEMPER = {
  intro: key('Clear Depths to earn Storm Marks. Respec freely anytime.'),
  resetMarks: key('Reset all Marks'),
} as const;

interface TemperCardView {
  readonly rank: HTMLElement;
  readonly current: HTMLElement;
  readonly next: HTMLElement;
  readonly pips: readonly HTMLElement[];
  readonly minus: HTMLButtonElement;
  readonly plus: HTMLButtonElement;
}

export interface TemperPane {
  readonly element: HTMLElement;
  render(info: TableView['temper']): void;
}

function marksLine(available: number, earned: number, max: number): string {
  return t('{available} available · {earned}/{max} earned', { available, earned, max });
}

export function createTemperPane(parent: HTMLElement, context: HudContext, marksBadge: HTMLElement, refresh: () => void): TemperPane {
  const temperPane: HTMLDivElement = el('div', 'rt-pane rt-temper-pane', parent);
  const temperSummary: HTMLDivElement = el('div', 'rt-temper-summary', temperPane);
  const temperHeadline: HTMLDivElement = label('rt-temper-headline', '', temperSummary);
  label('rt-temper-intro', t(TEMPER.intro), temperSummary);
  const temperList: HTMLDivElement = el('div', 'rt-temper-list', temperPane);
  const resetBtn: HTMLButtonElement = el('button', 'rt-reset', temperPane);
  resetBtn.type = 'button';
  resetBtn.textContent = t(TEMPER.resetMarks);
  const vows: VowList = createVowList(temperPane, context, refresh);
  const temperCards: Map<TemperPillar, TemperCardView> = new Map<TemperPillar, TemperCardView>();
  let canReset: boolean = false;

  resetBtn.addEventListener('click', (): void => {
    if (!canReset) return;
    context.api.send({ type: 'temper_reset' });
    refresh();
  });

  const ensureTemperCard = (row: TemperPillarRow): TemperCardView => {
    const existing: TemperCardView | undefined = temperCards.get(row.id);
    if (existing !== undefined) return existing;
    const card: HTMLDivElement = el('div', 'rt-temper-card', temperList);
    const top: HTMLDivElement = el('div', 'rt-temper-top', card);
    label('rt-temper-name', row.name, top);
    const controls: HTMLDivElement = el('div', 'rt-temper-controls', top);
    const minus: HTMLButtonElement = el('button', 'rt-temper-btn', controls);
    minus.type = 'button';
    minus.textContent = '−';
    const rank: HTMLDivElement = label('rt-temper-rank', '', controls);
    const plus: HTMLButtonElement = el('button', 'rt-temper-btn', controls);
    plus.type = 'button';
    plus.textContent = '+';
    const pipsHolder: HTMLDivElement = el('div', 'rt-temper-pips', card);
    const pips: HTMLElement[] = Array.from({ length: row.max }, (): HTMLElement => el('span', 'rt-pip', pipsHolder));
    const current: HTMLDivElement = label('rt-temper-current', '', card);
    const next: HTMLDivElement = label('rt-temper-next', '', card);
    minus.addEventListener('click', (): void => {
      context.api.send({ type: 'temper', pillar: row.id, delta: -1 });
      refresh();
    });
    plus.addEventListener('click', (): void => {
      context.api.send({ type: 'temper', pillar: row.id, delta: 1 });
      refresh();
    });
    const built: TemperCardView = { rank, current, next, pips, minus, plus };
    temperCards.set(row.id, built);
    return built;
  };

  const render = (info: TableView['temper']): void => {
    canReset = info.canReset;
    const waiting: number = info.available + vowsWaiting(context.api.world);
    setText(marksBadge, waiting > 0 ? String(waiting) : '', true);
    setClass(marksBadge, 'shown', waiting > 0);
    vows.render(context.api.world);
    setText(temperHeadline, marksLine(info.available, info.earned, info.maxMarks), true);
    setClass(resetBtn, 'off', !info.canReset);
    for (const row of info.pillars) {
      const card: TemperCardView = ensureTemperCard(row);
      setText(card.rank, `${row.rank}/${row.max}`, true);
      setText(card.current, row.current, false);
      setText(card.next, row.next, false);
      setClass(card.minus, 'off', !row.canRemove);
      setClass(card.plus, 'off', !row.canAdd);
      card.pips.forEach((pip: HTMLElement, index: number): void => {
        setClass(pip, 'filled', index < row.rank);
      });
    }
  };

  return { element: temperPane, render };
}
