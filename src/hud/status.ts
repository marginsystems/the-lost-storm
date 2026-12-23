import { seatPart } from './hud-gate.ts';
import type { Content } from '../../sim/content/types.ts';
import { xpToNextLevel } from '../../sim/progression.ts';
import type { XpReduction } from '../../sim/content/types.ts';
import type { NoticeReason, PlayerState, World } from '../../sim/world/types.ts';
import { clamp01, el, setText } from './dom.ts';
import { reducedLine } from './xp-note.ts';
import { createXpTurn, xpMove, XP_TURN } from './xp-line.ts';
import type { XpMove, XpPoint, XpTurn } from './xp-line.ts';
import { key, t } from '../../sim/text/translate.ts';

const STATUS = {
  noticeMs: 1800,
  reducedMs: 4000,
  xpStep: 0.002,
} as const;

const NOTICE_TEXT: Readonly<Record<NoticeReason, string>> = {
  wrong_weapon: key('Needs another weapon'),
  wall_full: key('Wall at maximum length'),
  no_mana: key('Not enough mana'),
  on_cooldown: key('Not ready yet'),
  inventory_full: key('Inventory is full'),
  flask_empty: key('The flask is empty'),
  life_full: key('Life is already full'),
  mana_full: key('Mana is already full'),
  no_gold: key('Not enough gold'),
  stash_full: key('Stash is full'),
  legendary_limit: key('No more Legendary items can be worn at once'),
  portal_town: key('No way opens from here'),
  portal_boss: key('The fight holds the way shut'),
  unidentified: key('It has to be identified before it can be worn'),
  run_refused: key('That descent cannot be set'),
  run_level: key('Descent opens at Level 60'),
  duel_gear: key('Your gear is set aside for the duel'),
};

export interface Notices {
  readonly element: HTMLElement;
  show(reason: NoticeReason): void;
  say(text: string): void;
}

export interface XpBar {
  readonly element: HTMLElement;
  update(player: PlayerState, content: Content): void;
  gained(reduced: XpReduction | null): void;
}

export interface WorldStatus {
  update(world: World): void;
}

export function createNotices(parent: HTMLElement): Notices {
  const element: HTMLDivElement = el('div', 'hud-notice', parent);
  let timer: number | null = null;
  const put = (text: string, refused: boolean): void => {
    element.classList.toggle('refused', refused);
    setText(element, text, true);
    element.classList.add('visible');
    if (timer !== null) window.clearTimeout(timer);
    timer = window.setTimeout((): void => {
      element.classList.remove('visible');
      timer = null;
    }, STATUS.noticeMs);
  };
  return {
    element,
    say(text: string): void {
      put(text, false);
    },
    show(reason: NoticeReason): void {
      put(t(NOTICE_TEXT[reason]), true);
    },
  };
}

export function createXpBar(parent: HTMLElement): XpBar {
  const element: HTMLDivElement = el('div', 'hud-xp', parent);
  seatPart(element, 'xp');
  const level: HTMLDivElement = el('div', 'xp-level', element);
  const track: HTMLDivElement = el('div', 'xp-track', element);
  const gain: HTMLDivElement = el('div', 'xp-gain', track);
  const fill: HTMLDivElement = el('div', 'xp-fill', track);
  const note: HTMLDivElement = el('div', 'xp-note', element);
  let shown: XpPoint | null = null;
  const turns: XpTurn = createXpTurn(
    {
      start(from: number): void {
        fill.style.setProperty('--xp-from', String(from));
        track.classList.add(XP_TURN.className);
      },
      stop: (): void => track.classList.remove(XP_TURN.className),
      after(ms: number, run: () => void): void {
        window.setTimeout(run, ms);
      },
      nextFrame(run: () => void): void {
        window.requestAnimationFrame(run);
      },
    },
    (): number => shown?.fraction ?? 0,
  );
  let noteTimer: number | null = null;
  return {
    element,
    gained(reduced: XpReduction | null): void {
      const line: string | null = reducedLine(reduced);
      if (line === null) return;
      setText(note, line, note.classList.contains('visible'));
      note.classList.add('visible');
      if (noteTimer !== null) window.clearTimeout(noteTimer);
      noteTimer = window.setTimeout((): void => {
        note.classList.remove('visible');
        noteTimer = null;
      }, STATUS.reducedMs);
    },
    update(player: PlayerState, content: Content): void {
      setText(level, String(player.level), true);
      const need: number = xpToNextLevel(content.player.xp, player.level);
      const fraction: number = need > 0 ? clamp01(player.xp / need) : 0;
      const quantised: number = Math.round(fraction / STATUS.xpStep) * STATUS.xpStep;
      const now: XpPoint = { level: player.level, fraction: quantised };
      const move: XpMove = xpMove(shown, now);
      if (move === 'still') return;
      if (move === 'turn') turns.turn(shown?.fraction ?? 0);
      fill.style.setProperty('--xp-to', String(quantised));
      shown = now;
      gain.style.transform = `scaleX(${quantised})`;
      fill.style.transform = `scaleX(${quantised})`;
    },
  };
}

export function createSurgeStatus(parent: HTMLElement): WorldStatus {
  const element: HTMLDivElement = el('div', 'hud-top', parent);
  const surge: HTMLDivElement = el('div', 'surge-label', element);
  const gather: HTMLDivElement = el('div', 'surge-gather', element);
  let gathering: boolean | null = null;
  let surging: boolean | null = null;
  return {
    update(world: World): void {
      const inSurgeZone: boolean = world.zone.surge !== null;
      if (inSurgeZone !== surging) {
        surging = inSurgeZone;
        element.classList.toggle('visible', inSurgeZone);
      }
      if (inSurgeZone) setText(surge, t('Surge {surge}', { surge: world.surge }), true);
      const timer: number | null = world.surgeTimer;
      const active: boolean = timer !== null;
      if (timer !== null) setText(gather, t('The storm gathers… {seconds}', { seconds: Math.max(0, Math.ceil(timer)) }), true);
      if (active !== gathering) {
        gathering = active;
        gather.classList.toggle('visible', active);
      }
    },
  };
}
