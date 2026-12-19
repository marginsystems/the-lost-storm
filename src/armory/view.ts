import type { AffixDef, Content, ItemBaseDef, RarityDef } from '../../sim/content/types.ts';
import { itemLines, itemName, leanedWeight, rarityOf, slotName } from '../../sim/items.ts';
import { describeMod, isRatio, statLabel } from '../../sim/stat-text.ts';
import type { ItemInstance } from '../../sim/world/types.ts';
import { picturePosition } from './pictures.ts';
import { ranges } from './rolls.ts';
import type { RollRange } from './rolls.ts';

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

function amount(affix: AffixDef, value: number): string {
  return isRatio(affix.stat, affix.op) ? `${Number((value * 100).toFixed(2))}%` : String(value);
}

function rollTable(pool: readonly RollRange[], item: ItemInstance, market: boolean): HTMLElement {
  const table: HTMLTableElement = node('table');
  const head: HTMLTableRowElement = table.insertRow();
  for (const title of ['Stat', ...(market ? ['Actual'] : []), 'Min', 'Max']) head.append(node('th', title));
  for (const { affix, low, high } of pool) {
    const row: HTMLTableRowElement = table.insertRow();
    row.insertCell().append(statLabel(affix.stat), node('small', `${affix.label} · Lv ${affix.minLevel}+`));
    if (market) {
      const actual: number | undefined = item.affixes.find((roll): boolean => roll.affix === affix.id)?.value;
      const cell: HTMLTableCellElement = row.insertCell();
      if (actual === undefined) cell.textContent = '—';
      else {
        cell.textContent = amount(affix, actual);
        if (actual < low || actual > high) cell.append(node('small', 'Outside range', 'outside'));
        else if (actual === high) cell.append(node('small', 'Max', 'perfect'));
      }
    }
    row.insertCell().textContent = amount(affix, low);
    row.insertCell().textContent = amount(affix, high);
  }
  return table;
}

export function inspect(content: Content, base: ItemBaseDef, item: ItemInstance, market: boolean, prices?: HTMLElement): HTMLElement {
  const panel: HTMLElement = node('div');
  if (base.slot === null) return panel;
  const rarity: RarityDef = rarityOf(content, item);
  const heading: HTMLElement = node('div', '', 'identity');
  const name: HTMLElement = node('div');
  const quality: HTMLElement = node('strong', `${rarity.name} · ${slotName(base.slot)} · Level ${item.level}`);
  quality.style.color = rarity.color;
  name.append(quality, node('h2', itemName(content, item)));
  heading.append(icon(base), name);
  panel.append(heading);
  if (item.unidentified === true) {
    panel.append(node('p', 'Unidentified. Rolls stay hidden until identification in game.'));
    return panel;
  }
  const stats: string[] = itemLines(content, item).filter((line): boolean => line.source === 'implicit').map((line): string => line.text);
  panel.append(node('p', stats.join('  ·  '), 'stats'));
  if (base.power !== null) panel.append(node('p', base.power.text, 'power'));
  if (prices !== undefined) panel.append(prices);
  const pool: RollRange[] = ranges(content, base.slot, rarity, item.level);
  const count: string = rarity.affixMin === rarity.affixMax ? String(rarity.affixMax) : `${rarity.affixMin}–${rarity.affixMax}`;
  panel.append(node('h3', market ? 'Rolls vs. current drops' : 'Possible rolls'), node('p', pool.length === 0 ? 'No random affixes.' : `${count} affixes · Each stat rolls once at most`));
  if (pool.length > 0) panel.append(rollTable(pool, item, market));
  for (const roll of item.affixes) {
    const affix: AffixDef | undefined = content.affixes.get(roll.affix);
    if (affix !== undefined && !pool.some((row): boolean => row.affix.id === roll.affix)) panel.append(node('p', `${describeMod({ ...affix, value: roll.value })} · Outside current pool`, 'power'));
  }
  if (market) panel.append(link('View in Armory →', `/armory/?base=${base.id}&level=${item.level}&rarity=${rarity.id}`), node('small', 'Trade with the Warden Auctioneer in the Hideout.'));
  else {
    const places: string[] = content.leans.filter((lean): boolean => content.leaning && leanedWeight(content, base, lean) > base.dropWeight).map((lean): string => lean.name);
    if (base.dropWeight === 0) panel.append(node('p', 'Outside the random drop pool. Rolls shown are hypothetical.'));
    else if (places.length > 0) panel.append(node('p', `Favoured in ${places.join(', ')}.`));
  }
  return panel;
}
