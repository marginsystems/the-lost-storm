import type { CreateRefusal } from '../backend/characters-api.ts';
import type { RemoveOutcome } from '../backend/roster-store.ts';
import { ROSTER } from '../backend/roster.ts';
import type { Roster, Slot } from '../backend/roster.ts';
import { nameMessage } from './lobby-model.ts';
import { key, t, tn } from '../../sim/text/translate.ts';

export const STRIP_TEXT = {
  heading: key('Characters'),
  unnamed: key('The one who woke'),
  fresh: key('Not yet woken'),
  newCharacter: key('New character'),
  newDetail: key('A name, then who wakes'),
  firstFirst: key('Play or name your first character first.'),
  offAccount: key('Not on your account: no free slot'),
  create: key('Create'),
  cancel: key('Cancel'),
  choose: key('Choose for me'),
  placeholder: key('Their name'),
  unreachable: key('The server could not be reached. Try again in a moment.'),
  deleteLabel: key('Delete character'),
  deleteYes: key('Delete for good'),
  startOverYes: key('Erase and start over'),
  keep: key('Keep this character'),
  offline: key('The server could not be reached, so nothing was deleted. Try again in a moment.'),
} as const;

export interface HeroNames {
  readonly name: (id: string) => string | null;
}

export type CardView =
  | { readonly kind: 'character'; readonly key: string; readonly name: string; readonly detail: string; readonly active: boolean; readonly note: string | null }
  | { readonly kind: 'empty'; readonly key: string; readonly name: string; readonly detail: string; readonly open: boolean; readonly note: string | null };

export interface LiveCharacter {
  readonly name: string | null;
  readonly hero: string | null;
  readonly level: number | null;
}

export interface StripFacts {
  readonly roster: Roster;
  readonly heroes: HeroNames;
  readonly firstOnServer: boolean;
  readonly accountFull: boolean;
  readonly live: LiveCharacter;
}

export const EMPTY_KEY: string = 'new';

function shownSlot(slot: Slot, facts: StripFacts): Slot {
  if (slot.key !== facts.roster.active) return slot;
  return { ...slot, name: facts.live.name ?? slot.name, hero: facts.live.hero, level: facts.live.level };
}

function detailOf(slot: Slot, heroes: HeroNames): string {
  const hero: string | null = slot.hero === null ? null : heroes.name(slot.hero);
  if (slot.level === null) return hero === null ? t(STRIP_TEXT.fresh) : t('Not yet woken · {hero}', { hero });
  return hero === null ? t('Level {level}', { level: slot.level }) : t('Level {level} · {hero}', { level: slot.level, hero });
}

export function canCreate(facts: StripFacts): boolean {
  return facts.roster.slots.length < ROSTER.max && facts.firstOnServer;
}

export function litCards(cards: readonly CardView[], picked: string): readonly CardView[] {
  return cards.map((card: CardView): CardView => (card.kind === 'character' ? { ...card, active: card.key === picked } : card));
}

export function stripCards(facts: StripFacts): readonly CardView[] {
  const cards: CardView[] = facts.roster.slots.map((stored: Slot): CardView => {
    const slot: Slot = shownSlot(stored, facts);
    return {
      kind: 'character',
      key: slot.key,
      name: slot.name ?? t(STRIP_TEXT.unnamed),
      detail: detailOf(slot, facts.heroes),
      active: slot.key === facts.roster.active,
      note: slot.id === null && !slot.legacy && facts.accountFull ? t(STRIP_TEXT.offAccount) : null,
    };
  });
  if (facts.roster.slots.length < ROSTER.max) {
    const open: boolean = canCreate(facts);
    cards.push({ kind: 'empty', key: EMPTY_KEY, name: t(STRIP_TEXT.newCharacter), detail: t(STRIP_TEXT.newDetail), open, note: open ? null : t(STRIP_TEXT.firstFirst) });
  }
  return cards;
}

export function sameCards(left: readonly CardView[] | null, right: readonly CardView[]): boolean {
  if (left === null || left.length !== right.length) return false;
  return left.every((card: CardView, index: number): boolean => {
    const other: CardView | undefined = right[index];
    if (other === undefined || card.kind !== other.kind) return false;
    if (card.key !== other.key || card.name !== other.name || card.detail !== other.detail || card.note !== other.note) return false;
    if (card.kind === 'character' && other.kind === 'character') return card.active === other.active;
    if (card.kind === 'empty' && other.kind === 'empty') return card.open === other.open;
    return false;
  });
}

export function fullText(): string {
  return tn('This account already has {count} character.', 'This account already has {count} characters.', ROSTER.max);
}

export function createRefusalText(reason: CreateRefusal): string {
  return reason === 'character_limit' ? fullText() : nameMessage(reason);
}

export interface DeleteWording {
  readonly ask: string;
  readonly yes: string;
}

export function deleteWording(name: string, only: boolean): DeleteWording {
  if (only) return { ask: t('Start over? {name} and everything they carry is gone for good.', { name }), yes: t(STRIP_TEXT.startOverYes) };
  return { ask: t('Delete {name}? This character and everything they carry is gone for good.', { name }), yes: t(STRIP_TEXT.deleteYes) };
}

export function removeRefusalText(outcome: RemoveOutcome, name: string): string | null {
  if (outcome === 'removed') return null;
  return outcome === 'listed' ? t('{name} still has auction house business. Cancel its listings and collect what is waiting first.', { name }) : t(STRIP_TEXT.offline);
}
