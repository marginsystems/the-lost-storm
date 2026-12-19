import type { AffixDef, Content, ItemBaseDef, RarityDef } from '../../sim/content/types.ts';
import { itemLines, itemName, leanedWeight, rarityOf, slotName } from '../../sim/items.ts';
import { isRatio, statLabel } from '../../sim/stat-text.ts';
import type { ItemInstance } from '../../sim/world/types.ts';
import { picturePosition } from './pictures.ts';
import { ranges, rollSpot } from './rolls.ts';
import type { RollRange, RollSpot } from './rolls.ts';

export function node<K extends keyof HTMLElementTagNameMap>(tag: K, text: string = '', style: string = ''): HTMLElementTagNameMap[K] {
  const element: HTMLElementTagNameMap[K] = document.createElement(tag);
  element.textContent = text;
  element.className = style;
  return element;
}

export function link(text: string, href: string): HTMLAnchorElement {
  const element: HTMLAnchorElement = node('a', text);
  element.href = href;
  return element;
}

export function button(text: string, action: () => void, selected?: boolean): HTMLButtonElement {
  const element: HTMLButtonElement = node('button', text);
  element.type = 'button';
  if (selected !== undefined) element.setAttribute('aria-pressed', String(selected));
  element.addEventListener('click', action);
  return element;
}

export function icon(base: ItemBaseDef): HTMLElement {
  const element: HTMLElement = node('span', '', 'glyph');
  const position: string | null = picturePosition(base);
  if (position !== null) element.style.backgroundPosition = position;
  else element.hidden = true;
  element.setAttribute('aria-hidden', 'true');
  return element;
}

export function gold(price: number): HTMLElement {
  const element: HTMLElement = node('b', '', 'gold');
  element.append(price.toLocaleString('en-US'), node('span', ' gold', 'unseen'));
  return element;
}

export function graded(text: string, rarity: RarityDef, tag: 'span' | 'h2'): HTMLElement {
  const element: HTMLElement = node(tag, text, 'name');
  element.style.color = rarity.color;
  return element;
}

export function identity(content: Content, base: ItemBaseDef, item: ItemInstance): HTMLElement {
  const rarity: RarityDef = rarityOf(content, item);
  const heading: HTMLElement = node('div', '', 'identity');
  const words: HTMLElement = node('div');
  const kind: string = base.slot === null ? '' : ` · ${slotName(base.slot)}`;
  words.append(graded(itemName(content, item), rarity, 'h2'), node('small', `${rarity.name}${kind} · Level ${item.level}`));
  heading.append(icon(base), words);
  return heading;
}

export function implicitText(content: Content, item: ItemInstance, preview: boolean = false): string {
  return itemLines(content, item, preview).filter((line): boolean => line.source === 'implicit').map((line): string => line.text).join(' · ');
}

export function summaryText(content: Content, item: ItemInstance): string {
  return item.unidentified === true ? 'Unidentified' : itemLines(content, item).map((line): string => line.text).join(' · ');
}

function amount(affix: AffixDef, value: number): string {
  return isRatio(affix.stat, affix.op) ? `${Number((value * 100).toFixed(2))}%` : String(value);
}

export function rolled(content: Content, base: ItemBaseDef, item: ItemInstance): HTMLElement {
  const list: HTMLElement = node('div', '', 'rolls');
  if (base.slot === null) return list;
  const pool: RollRange[] = ranges(content, base.slot, rarityOf(content, item), item.level);
  for (const roll of item.affixes) {
    const affix: AffixDef | undefined = content.affixes.get(roll.affix);
    if (affix === undefined) continue;
    const range: RollRange | undefined = pool.find((entry: RollRange): boolean => entry.affix.id === affix.id);
    const spot: RollSpot = rollSpot(range, roll.value);
    const row: HTMLElement = node('div', '', spot.kind);
    const value: HTMLElement = node('b', amount(affix, roll.value));
    if (spot.kind === 'max') value.append(node('span', ', highest roll', 'unseen'));
    row.append(node('span', statLabel(affix.stat)), value);
    if (spot.kind === 'outside') row.append(node('small', affix.rollCap !== undefined && roll.value > affix.rollCap ? 'Above the current cap' : 'Outside current rolls'));
    else if (range !== undefined) {
      const track: HTMLElement = node('i');
      track.style.setProperty('--roll', String(spot.kind === 'max' ? 1 : spot.at));
      const span: HTMLElement = node('small');
      span.append(amount(affix, range.low), track, amount(affix, range.high));
      row.append(span);
    }
    list.append(row);
  }
  return list;
}

export function possible(content: Content, base: ItemBaseDef, item: ItemInstance): HTMLElement {
  const body: HTMLElement = node('div', '', 'possible');
  if (base.slot === null) return body;
  const rarity: RarityDef = rarityOf(content, item);
  const pool: RollRange[] = ranges(content, base.slot, rarity, item.level);
  if (pool.length > 0) {
    const count: string = rarity.affixMin === rarity.affixMax ? String(rarity.affixMax) : `${rarity.affixMin}–${rarity.affixMax}`;
    const table: HTMLElement = node('dl');
    for (const { affix, low, high } of pool) {
      const row: HTMLElement = node('div');
      row.append(node('dt', statLabel(affix.stat)), node('dd', low === high ? amount(affix, low) : `${amount(affix, low)}–${amount(affix, high)}`));
      table.append(row);
    }
    body.append(node('h3', `Rolls ${count} of these`), table);
  }
  if (rarity.id === 'rare') body.append(link('Shared slot stats and roll limits →', '/guide/items/#rare-' + base.slot));
  const places: string[] = content.leans.filter((lean): boolean => content.leaning && leanedWeight(content, base, lean) > base.dropWeight).map((lean): string => lean.name);
  if (base.dropWeight === 0) body.append(node('p', 'Does not drop at random.'));
  else if (places.length > 0) body.append(node('p', `Drops more in ${places.join(', ')}.`));
  return body;
}
