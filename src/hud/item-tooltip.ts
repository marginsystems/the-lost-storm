import type { ArmourMaterial, Content, ItemBaseDef, ItemSlot, ItemUse, RarityDef, WeaponGroup, ZoneDef } from '../../sim/content/types.ts';
import { isUnidentified } from '../../sim/identify.ts';
import { readItem, readingLines } from '../../sim/item-reading.ts';
import type { Headline, ItemReading, ReadingRow } from '../../sim/item-reading.ts';
import type { Weigher } from './gear-focus.ts';
import { focusName, focusOf, subjectOf, trialThreat } from './gear-focus.ts';
import { VERDICT, prioritized, itemVerdict, verdictChanges, verdictNote } from '../../sim/item-verdict.ts';
import type { Priority, Verdict, VerdictChange, VerdictKind, VerdictSubject } from '../../sim/item-verdict.ts';
import { baseOf, itemName, rarityOf, slotName, slotOf } from '../../sim/items.ts';
import { familyReading } from '../../sim/powers.ts';
import type { FamilyPiece, FamilyReading } from '../../sim/powers.ts';
import { countOf } from '../../sim/stacks.ts';
import { threatNear } from '../../sim/threat.ts';
import type { Threat } from '../../sim/threat.ts';
import type { ItemInstance } from '../../sim/world/types.ts';
import { heldText } from './cell-count.ts';
import { el, label } from './dom.ts';
import type { HudApi } from './hud-api.ts';
import { setPlate } from './item-art/plate.ts';
import { setPicture } from './item-picture.ts';
import { baseFamily, familyLine, familyRow } from './weapon-family.ts';
import { key, t } from '../../sim/text/translate.ts';

interface KnownThreat {
  readonly content: Content;
  readonly visited: string;
  readonly zone: string;
  readonly level: number;
  readonly threat: Threat;
}

let knownThreat: KnownThreat | null = null;

export function threatFor(content: Content, visited: readonly string[], zone: ZoneDef, level: number): Threat {
  const seen: string = visited.join('\n');
  const known: KnownThreat | null = knownThreat;
  if (known !== null && known.content === content && known.visited === seen && known.zone === zone.id && known.level === level) return known.threat;
  const threat: Threat = threatNear(content, visited, zone, level);
  knownThreat = { content, visited: seen, zone: zone.id, level, threat };
  return threat;
}

export const TOOLTIP_WORDS: { readonly unverified: string; readonly unidentified: string; readonly unread: string } = {
  unverified: key('Unverified'),
  unidentified: key('Unidentified'),
  unread: key('Its lines are hidden until the Appraiser in the Hideout reads it.'),
};

const MATERIAL_NAMES: Readonly<Record<ArmourMaterial, string>> = {
  cloth: key('Cloth'),
  leather: key('Leather'),
  mail: key('Mail'),
  plate: key('Plate'),
};

export const USE_WORDS: Readonly<Record<ItemUse['type'], string>> = {
  portal: key('Opens a way to the Hideout. Step through it again to come back here.'),
};

const VERDICT_WORDS: Readonly<Record<VerdictKind, string>> = {
  better: key('Better'),
  worse: key('Worse'),
  trade: key('Trade'),
  same: key('Same'),
  switch: key('Other weapon'),
};

function deltaClass(delta: number | null): string {
  if (delta === null || delta === 0) return '';
  return delta > 0 ? ' better' : ' worse';
}

const FIGURE: RegExp = /^([+−-]?\d[\d.,]*%?)\s+(\S.*)$/u;

export interface RowWords {
  readonly figure: string;
  readonly name: string;
}

export function rowWords(text: string): RowWords {
  const parts: RegExpExecArray | null = FIGURE.exec(text);
  return { figure: parts?.[1] ?? '', name: parts?.[2] ?? text };
}

export function deltaShown(row: ReadingRow): string | null {
  return row.deltaText === null || row.deltaText === rowWords(row.text).figure ? null : row.deltaText;
}

function appendRow(parent: HTMLElement, row: ReadingRow, className: string): void {
  const words: RowWords = rowWords(row.text);
  const shown: string | null = deltaShown(row);
  const fresh: boolean = row.deltaText !== null && shown === null;
  const line: HTMLDivElement = el('div', `tip-row ${className}${fresh ? ` fresh${deltaClass(row.delta)}` : ''}`, parent);
  label('tip-row-figure', words.figure, line);
  label('tip-row-text', words.name, line);
  if (shown !== null) label(`tip-delta${deltaClass(row.delta)}`, shown, line);
}

function appendHeadline(parent: HTMLElement, headline: Headline): void {
  if (headline.kind === 'none') return;
  const block: HTMLDivElement = el('div', 'tip-headline', parent);
  if (headline.kind === 'damage') {
    label('tip-headline-value', `${Math.round(headline.min)}–${Math.round(headline.max)}`, block);
    label('tip-headline-name', t('Damage'), block);
    if (headline.delta !== null && headline.delta !== 0) label(`tip-delta${deltaClass(headline.delta)}`, t('{sign}{amount} base hit', { sign: headline.delta > 0 ? '+' : '−', amount: Math.abs(headline.delta) }), block);
    return;
  }
  const words: RowWords = rowWords(headline.row.text);
  label('tip-headline-value', words.figure === '' ? words.name : words.figure, block);
  if (words.figure !== '') label('tip-headline-name', words.name, block);
  const shown: string | null = deltaShown(headline.row);
  if (shown !== null) label(`tip-delta${deltaClass(headline.row.delta)}`, shown, block);
}

function verdictWord(kind: VerdictKind, focus: Priority): string {
  const word: string = t(VERDICT_WORDS[kind]);
  return focus === 'balanced' ? word : t('{result} · {focus}', { result: word, focus: focusName(focus) });
}

interface Weighed {
  readonly verdict: Verdict;
  readonly target: string | null;
}

function weigh(api: Weigher, item: ItemInstance, subject: VerdictSubject = subjectOf(api)): Weighed | null {
  const { content, player, zone } = api.world;
  const trial: Threat | null = trialThreat(api.world);
  const verdict: Verdict | null = itemVerdict(content, subject, trial ?? threatFor(content, player.visited, zone, player.level), item);
  return verdict === null ? null : { verdict, target: trial?.zones[0]?.name ?? null };
}

export function wearVerdict(api: Weigher, item: ItemInstance): VerdictKind | null {
  const weighed: Weighed | null = weigh(api, item);
  return weighed === null ? null : prioritized(weighed.verdict, focusOf(api).priority);
}

export function everyVerdict(api: Weigher, item: ItemInstance): readonly VerdictKind[] {
  const { priority, attack } = focusOf(api);
  const subjects: readonly VerdictSubject[] = attack === null ? [subjectOf(api)] : [subjectOf(api), subjectOf(api, null)];
  return subjects.flatMap((subject: VerdictSubject): VerdictKind[] => {
    const weighed: Weighed | null = weigh(api, item, subject);
    return weighed === null ? [] : [weighed.verdict.kind, prioritized(weighed.verdict, priority)];
  });
}

function appendVerdict(parent: HTMLElement, verdict: Verdict, api: HudApi, target: string | null): void {
  const focus = focusOf(api);
  const kind: VerdictKind = prioritized(verdict, focus.priority);
  const block: HTMLDivElement = el('div', `tip-verdict ${kind}`, parent);
  label('tip-verdict-word', verdictWord(kind, focus.priority), block);
  const changes: readonly VerdictChange[] = verdictChanges(verdict);
  if (changes.length === 0) block.classList.add('plain');
  if (changes.length > 0) {
    const list: HTMLDivElement = el('div', 'tip-changes', block);
    for (const change of changes) label(`tip-change ${change.turn}`, change.text, list);
  }
  const details: string[] = [...(verdict.details?.lines ?? [])];
  if (target !== null) details.unshift(target);
  if (kind !== 'trade' && verdict.damage * verdict.toughness < 0 && Math.min(Math.abs(verdict.damage), Math.abs(verdict.toughness)) > VERDICT.clear) details.unshift(t('Trade-off'));
  if (details.length > 0) label('tip-verdict-note', details.join(' · '), block);
  const note: string | null = verdictNote(verdict);
  if (note !== null) label('tip-verdict-note', note, block);
}

function appendRows(parent: HTMLElement, reading: ItemReading): void {
  if (reading.rows.length + reading.lost.length === 0) return;
  const table: HTMLDivElement = el('div', 'tip-rows', parent);
  for (const line of readingLines(reading)) appendRow(table, line.row, line.lost ? 'lost' : 'own');
}

function appendPower(parent: HTMLElement, family: FamilyReading): void {
  const block: HTMLDivElement = el('div', 'tip-power', parent);
  label('tip-power-text', family.text, block);
  const line: HTMLDivElement = el('div', 'tip-family', parent);
  label('tip-family-name', t('{name} {count}/{total}', { name: family.name, count: Math.min(family.count, family.complete), total: family.complete }), line);
  family.pieces.forEach((piece: FamilyPiece): void => {
    label(piece.worn ? 'tip-family-piece worn' : 'tip-family-piece', piece.name, line);
  });
}

function itemCard(api: HudApi, item: ItemInstance, equipped: ItemInstance | null, compare: boolean, hint: string | null, className: string): HTMLElement {
  const content: Content = api.world.content;
  const root: HTMLDivElement = el('div', className, null);
  const rarity: RarityDef = rarityOf(content, item);
  const slot: ItemSlot | null = slotOf(content, item);
  const base: ItemBaseDef | null = baseOf(content, item);
  root.style.setProperty('--rarity', rarity.color);
  const head: HTMLDivElement = el('div', 'tip-head', root);
  const picture: HTMLDivElement = el('div', 'tip-picture', head);
  setPlate(picture, rarity);
  setPicture(picture, api.itemImage(item), base);
  const heading: HTMLDivElement = el('div', 'tip-heading', head);
  label('tip-title', itemName(content, item), heading);
  const facts: HTMLDivElement = el('div', 'tip-facts', heading);
  const material: ArmourMaterial | null = base?.material ?? null;
  const kind: string = slot === null ? '' : material === null ? slotName(slot) : t('{material} {slot}', { material: t(MATERIAL_NAMES[material]), slot: slotName(slot) });
  label('tip-sub', slot === null ? rarity.name : t('{rarity} {kind}', { rarity: rarity.name, kind }), facts);
  label('tip-sub', t('Item level {level}', { level: item.level }), facts);
  if (base !== null && base.stack > 1) label('tip-sub', heldText(countOf(item), base.stack), facts);
  if (api.unverified(item)) label('tip-sub tip-unverified', t(TOOLTIP_WORDS.unverified), facts);
  if (isUnidentified(item)) {
    label('tip-sub tip-unidentified', t(TOOLTIP_WORDS.unidentified), facts);
    label('tip-line unread', t(TOOLTIP_WORDS.unread), root);
    if (hint !== null) label('tip-hint', hint, root);
    return root;
  }
  const reading: ItemReading = readItem(content, item, equipped);
  appendHeadline(root, reading.headline);
  if (compare) {
    const weighed: Weighed | null = weigh(api, item);
    if (weighed !== null) appendVerdict(root, weighed.verdict, api, weighed.target);
  }
  appendRows(root, reading);
  const use: ItemUse | null = base?.use ?? null;
  if (use !== null) label('tip-line use', t(USE_WORDS[use.type]), root);
  const family: FamilyReading | null = familyReading(content, item, api.world.player.equipped);
  if (family !== null) appendPower(root, family);
  const weaponFamily: WeaponGroup | null = baseFamily(content, base);
  if (weaponFamily !== null) familyRow(weaponFamily, 'tip-weapon-family', familyLine(content, weaponFamily), root);
  if (hint !== null) label('tip-hint', hint, root);
  return root;
}

export function itemTooltip(api: HudApi, item: ItemInstance, equipped: ItemInstance | null, hint: string | null): HTMLElement {
  const pair: HTMLDivElement = el('div', 'tip-pair', null);
  const worn: boolean = Object.values(api.world.player.equipped).some((held: ItemInstance | null): boolean => held !== null && held.uid === item.uid);
  if (equipped !== null && !isUnidentified(item)) {
    const side: HTMLElement = itemCard(api, equipped, null, false, null, 'tip tip-item tip-equipped');
    side.prepend(label('tip-worn', t('Equipped'), side));
    pair.append(side);
  }
  pair.append(itemCard(api, item, equipped, !worn, hint, 'tip tip-item'));
  return pair;
}
