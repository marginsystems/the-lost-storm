import { createBrowserStore } from '../storage.ts';
import { markRecord } from './storm-marks.ts';
import { liveCharacterSheet } from '../../sim/character-sheet.ts';
import type { CharacterSheet, SheetBonus, SkillOffence } from '../../sim/character-sheet.ts';
import type { HudContext, PanelView } from './context.ts';
import { DEFENCE_ROWS, OFFENCE_ROWS, rowNote, SOURCES } from './character-rows.ts';
import type { SheetRow } from './character-rows.ts';
import { springTo, stepSpring } from './character-spring.ts';
import type { Spring } from './character-spring.ts';
import { el, label, setText } from './dom.ts';
import { attachTooltip } from './tooltip.ts';
import { playerStats } from '../../sim/tally.ts';
import type { PlayerStats } from '../../sim/tally.ts';
import type { World } from '../../sim/world/types.ts';
import { countText, foundLines, ownFigures, playedText, recordLines } from './record-lines.ts';
import type { FoundLine, RecordFigures, RecordLine } from './record-lines.ts';
import { attachBuildShareButtons } from './tree-share.ts';
import { key, t } from '../../sim/text/translate.ts';

const CHARACTER = {
  refreshInterval: 0.2,
  inventoryGap: 8,
  edge: 16,
  nothing: 1e-9,
} as const;

interface Column {
  readonly title: string;
  readonly rows: readonly SheetRow[];
}

const COLUMNS: readonly Column[] = [
  { title: key('Defence'), rows: DEFENCE_ROWS },
  { title: key('Offence'), rows: OFFENCE_ROWS },
];

export interface CharacterPanel extends PanelView {
  update(dt: number): void;
}

interface Animated {
  readonly node: HTMLElement;
  readonly springs: Spring[];
  readonly format: (values: readonly number[]) => string;
  text: string;
}

function animated(node: HTMLElement, format: Animated['format']): Animated {
  return { node, springs: [], format, text: '' };
}

function aim(view: Animated, targets: readonly number[]): void {
  if (view.springs.length !== targets.length) {
    view.springs.length = 0;
    for (const target of targets) view.springs.push({ value: target, velocity: 0, target });
  } else {
    targets.forEach((target: number, index: number): void => {
      const spring: Spring | undefined = view.springs[index];
      if (spring !== undefined) springTo(spring, target);
    });
  }
}

function aimRow(view: Animated, targets: readonly number[]): void {
  aim(view, targets);
  view.node.classList.toggle('nothing', targets.every((target: number): boolean => Math.abs(target) < CHARACTER.nothing));
}

function draw(view: Animated, dt: number): void {
  for (const spring of view.springs) stepSpring(spring, dt);
  const text: string = view.format(view.springs.map((spring: Spring): number => spring.value));
  if (text === view.text) return;
  view.text = text;
  view.node.textContent = text;
}

function snap(view: Animated): void {
  for (const spring of view.springs) {
    spring.value = spring.target;
    spring.velocity = 0;
  }
  draw(view, 0);
}

function line(parent: HTMLElement, name: string, value: string): void {
  const row: HTMLDivElement = el('div', 'cs-tip-line', parent);
  label('cs-tip-name', name, row);
  label('cs-tip-value', value, row);
}

function signed(row: SheetRow, values: readonly number[]): string {
  const negative: boolean = values.every((value: number): boolean => value < 0);
  return `${negative ? '−' : '+'}${row.format(values.map((value: number): number => Math.abs(value))).replace(/^\+/, '')}`;
}

function rowTip(row: SheetRow, sheet: CharacterSheet): HTMLElement {
  const tip: HTMLDivElement = el('div', 'tip cs-tip', null);
  label('cs-tip-title', t(row.name), tip);
  for (const entry of SOURCES) {
    const values: readonly number[] = row.read(sheet, entry.source);
    if (values.every((value: number): boolean => Math.abs(value) < CHARACTER.nothing)) continue;
    line(tip, t(entry.title), entry.source === 'base' ? row.format(values) : signed(row, values));
  }
  const figure = row.id === undefined ? undefined : sheet.figures[row.id];
  if (figure !== undefined && figure.cap !== null) {
    line(tip, t('Total'), row.format([figure.stacked]));
    if (figure.penalty > 0) line(tip, t('Zone penalty'), signed(row, [-figure.penalty]));
    line(tip, t('Cap'), row.format([figure.cap]));
    line(tip, t('Effective'), row.format([figure.effective]));
  } else {
    line(tip, t('Total'), row.format(row.read(sheet, 'total')));
  }
  const note: string | null = rowNote(row, sheet);
  if (note !== null) label('cs-tip-note', note, tip);
  return tip;
}

export function foundTip(found: readonly FoundLine[]): HTMLElement {
  const tip: HTMLDivElement = el('div', 'tip cs-tip', null);
  label('cs-tip-title', t('Items found'), tip);
  if (found.length === 0) label('cs-tip-note', t('None yet'), tip);
  for (const entry of found) line(tip, entry.name, countText(entry.count));
  return tip;
}

function ownRecord(world: World): RecordFigures {
  const stats: PlayerStats = playerStats(world.content, { kills: world.player.kills, level: world.player.level, zone: world.zone.id, visited: world.player.visited, quests: world.player.quests, tally: world.player.tally });
  return ownFigures(world.content, stats);
}

interface RecordView {
  readonly line: RecordLine;
  readonly value: Animated | null;
  readonly text: HTMLElement;
}

function skillTip(skill: SkillOffence): HTMLElement {
  const tip: HTMLDivElement = el('div', 'tip cs-tip', null);
  label('cs-tip-title', skill.name, tip);
  line(tip, t('Weapon damage'), t('{value}%', { value: Math.round(skill.weaponPercent * 100) }));
  line(tip, t('Time per use'), t('{seconds}s', { seconds: skill.cycle.toFixed(2) }));
  if (skill.manaCost > 0) line(tip, t('Mana cost'), String(skill.manaCost));
  return tip;
}

export function createCharacterPanel(parent: HTMLElement, context: HudContext, inventory: HTMLElement): CharacterPanel {
  const element: HTMLDivElement = el('div', 'hud-panel right character-panel', parent);
  let sheet: CharacterSheet = liveCharacterSheet(context.api.world);
  const views: Animated[] = [];

  const head: HTMLDivElement = el('div', 'cs-head', element);
  const levelView: Animated = animated(label('cs-level', '', head), (values: readonly number[]): string => t('Level {level}', { level: Math.round(values[0] ?? 0) }));
  const xpView: Animated = animated(label('cs-xp', '', head), (values: readonly number[]): string => (sheet.atMaxLevel ? t('Max level') : t('{xp} / {next} XP', { xp: Math.round(values[0] ?? 0), next: Math.round(values[1] ?? 0) })));
  const track: HTMLDivElement = el('div', 'cs-track', element);
  const fill: HTMLDivElement = el('div', 'cs-fill', track);
  views.push(levelView, xpView);

  const columns: HTMLDivElement = el('div', 'cs-cols', element);
  const bound: { readonly row: SheetRow; readonly view: Animated }[] = [];
  let column: HTMLDivElement = columns;
  for (const group of COLUMNS) {
    column = el('div', 'cs-col', columns);
    const heading = label('cs-heading cs-row', t(group.title), column);
    label('cs-limit', t('Total / Cap'), heading);
    for (const row of group.rows) {
      const holder: HTMLDivElement = el('div', 'cs-row', column);
      label('cs-name', t(row.name), holder);
      const view: Animated = animated(el('div', 'cs-value', holder), (values: readonly number[]): string => {
        const cap = row.id === undefined ? null : sheet.figures[row.id].cap;
        return cap === null ? row.format(values) : `${row.format(values)} / ${row.format([cap])}`;
      });
      views.push(view);
      bound.push({ row, view });
      attachTooltip(context.tooltip, holder, (): HTMLElement => rowTip(row, sheet));
    }
  }

  label('cs-heading wide', t('Skills'), column);
  const skillTable: HTMLDivElement = el('div', 'cs-skills', column);
  let skillKey: string = '';
  let skillViews: { readonly hit: Animated; readonly rate: Animated }[] = [];

  label('cs-heading wide', t('Bonuses'), element);
  const bonusList: HTMLDivElement = el('div', 'cs-bonuses', element);
  let bonusKey: string = '';

  label('cs-heading wide', t('Record'), element);
  const markStore = createBrowserStore();
  const daily: HTMLDivElement = el('div', 'cs-name', element);
  const recordList: HTMLDivElement = el('div', 'cs-record', element);
  const shareRow: HTMLDivElement = el('div', 'cs-share', element);
  attachBuildShareButtons(shareRow, (): World => context.api.world);
  let record: RecordFigures = ownRecord(context.api.world);
  const recordViews: RecordView[] = recordLines(record).map((entry: RecordLine): RecordView => {
    const holder: HTMLDivElement = el('div', 'cs-row', recordList);
    label('cs-name', entry.name, holder);
    const text: HTMLDivElement = el('div', 'cs-value', holder);
    if (entry.id === 'found') attachTooltip(context.tooltip, holder, (): HTMLElement => foundTip(foundLines(context.api.world.content, record.found)));
    switch (entry.value.kind) {
      case 'count': {
        const view: Animated = animated(text, (values: readonly number[]): string => countText(values[0] ?? 0));
        views.push(view);
        return { line: entry, value: view, text };
      }
      case 'time': {
        const view: Animated = animated(text, (values: readonly number[]): string => playedText(values[0] ?? 0));
        views.push(view);
        return { line: entry, value: view, text };
      }
      case 'text':
        return { line: entry, value: null, text };
    }
    return { line: entry, value: null, text };
  });

  const aimRecord = (): void => {
    setText(daily, markRecord(markStore, new Date()), false);
    record = ownRecord(context.api.world);
    const lines: readonly RecordLine[] = recordLines(record);
    recordViews.forEach((view: RecordView, index: number): void => {
      const current: RecordLine | undefined = lines[index];
      if (current === undefined) return;
      switch (current.value.kind) {
        case 'count':
          if (view.value !== null) aim(view.value, [current.value.value]);
          return;
        case 'time':
          if (view.value !== null) aim(view.value, [current.value.seconds]);
          return;
        case 'text':
          setText(view.text, current.value.text, !fresh);
          return;
      }
    });
  };

  const rebuildSkills = (): void => {
    skillTable.replaceChildren();
    for (const view of skillViews) {
      views.splice(views.indexOf(view.hit), 1);
      views.splice(views.indexOf(view.rate), 1);
    }
    skillViews = sheet.skills.map((skill: SkillOffence): { readonly hit: Animated; readonly rate: Animated } => {
      const holder: HTMLDivElement = el('div', 'cs-skill', skillTable);
      label('cs-name', skill.name, holder);
      const hit: Animated = animated(el('div', 'cs-value', holder), (values: readonly number[]): string => `${Math.round(values[0] ?? 0)}–${Math.round(values[1] ?? 0)}`);
      const rate: Animated = animated(el('div', 'cs-value cs-rate', holder), (values: readonly number[]): string => t('{value}/s', { value: (values[0] ?? 0).toFixed(1) }));
      views.push(hit, rate);
      attachTooltip(context.tooltip, holder, (): HTMLElement | null => {
        const current: SkillOffence | undefined = sheet.skills.find((entry: SkillOffence): boolean => entry.id === skill.id);
        return current === undefined ? null : skillTip(current);
      });
      return { hit, rate };
    });
  };

  const rebuildBonuses = (): void => {
    bonusList.replaceChildren();
    if (sheet.bonuses.length === 0) label('cs-none', t('No bonuses yet'), bonusList);
    for (const bonus of sheet.bonuses) label(`cs-bonus ${bonus.source}`, bonus.text, bonusList);
  };

  const aimAll = (): void => {
    aim(levelView, [sheet.level]);
    aim(xpView, [sheet.xp, sheet.xpToNext]);
    for (const { row, view } of bound) {
      const figure = row.id === undefined ? undefined : sheet.figures[row.id];
      if (figure === undefined || figure.cap === null) {
        aimRow(view, row.read(sheet, 'total'));
        continue;
      }
      const value: number = Math.max(figure.effective, figure.stacked - figure.penalty);
      aimRow(view, [value]);
      view.node.classList.toggle('over-cap', value > figure.cap);
    }
    sheet.skills.forEach((skill: SkillOffence, index: number): void => {
      const pair = skillViews[index];
      if (pair === undefined) return;
      aim(pair.hit, [skill.hitMin, skill.hitMax]);
      aim(pair.rate, [skill.perSecond]);
    });
    fill.style.transform = `scaleX(${sheet.atMaxLevel ? 1 : sheet.xpToNext > 0 ? Math.min(1, sheet.xp / sheet.xpToNext) : 0})`;
  };

  let since: number = 0;
  let fresh: boolean = true;

  const refresh = (): void => {
    sheet = liveCharacterSheet(context.api.world);
    const nextSkillKey: string = sheet.skills.map((skill: SkillOffence): string => skill.id).join(',');
    const rebuilt: boolean = nextSkillKey !== skillKey;
    if (rebuilt) {
      skillKey = nextSkillKey;
      rebuildSkills();
    }
    const nextBonusKey: string = sheet.bonuses.map((bonus: SheetBonus): string => `${bonus.source}:${bonus.text}`).join('|');
    if (nextBonusKey !== bonusKey) {
      bonusKey = nextBonusKey;
      rebuildBonuses();
    }
    aimAll();
    aimRecord();
    if (fresh || rebuilt) {
      for (const view of views) snap(view);
      fresh = false;
    }
    since = 0;
  };

  const place = (): void => {
    const shifted: boolean = inventory.classList.contains('open');
    element.style.setProperty('--beside-right', `${shifted ? inventory.offsetWidth + CHARACTER.edge + CHARACTER.inventoryGap : CHARACTER.edge}px`);
  };

  return {
    element,
    refresh(): void {
      refresh();
      place();
    },
    update(dt: number): void {
      since += dt;
      if (since >= CHARACTER.refreshInterval) refresh();
      place();
      for (const view of views) draw(view, dt);
    },
  };
}
