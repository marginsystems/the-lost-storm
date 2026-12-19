import { prices } from './prices.ts';
import { mountSiteHeader } from '../site/header.ts';
import { loadContent } from '../../sim/content/content.ts';
import { ITEM_SLOTS } from '../../sim/content/types.ts';
import type { Content, ItemBaseDef, ItemSlot, RarityDef } from '../../sim/content/types.ts';
import { slotName } from '../../sim/items.ts';
import { statLabel } from '../../sim/stat-text.ts';
import { button, icon, inspect, node } from './view.ts';
import { gearBrowser } from './browser.ts';
import type { GearBrowser } from './browser.ts';
import { market } from './market.ts';

function armory(root: HTMLElement, content: Content): void {
  const marketFor: (base: string) => HTMLElement = prices(content);
  const query: URLSearchParams = new URLSearchParams(location.search);
  const gear: ItemBaseDef[] = [...content.itemBases.values()].filter((base): boolean => base.slot !== null);
  const browser: GearBrowser = gearBrowser(root, '← All gear');
  const { list, panel, filters, status } = browser;
  const search: HTMLInputElement = node('input');
  search.type = 'search';
  search.placeholder = 'Search gear or stats';
  search.setAttribute('aria-label', 'Search gear, powers or stats');
  browser.bar.prepend(search);
  let slot: ItemSlot | null = null;
  let legendary: boolean = false;
  let selected: ItemBaseDef | undefined = gear.find((base): boolean => base.id === query.get('base'));
  const requested: number = Number(query.get('level'));
  let level: number = Number.isInteger(requested) ? Math.min(content.player.xp.maxLevel, Math.max(1, requested)) : 1;
  let quality: string = query.get('rarity') ?? 'rare';

  function details(base: ItemBaseDef): void {
    const summary: HTMLElement = marketFor(base.id);
    const choices: RarityDef[] = content.rarities.filter((r): boolean => r.powers === (base.power !== null));
    const rarity: RarityDef | undefined = choices.find((r): boolean => r.id === quality) ?? choices.at(-1);
    if (rarity === undefined) return;
    const row: HTMLElement = node('div', '', 'grades');
    for (const r of choices) row.append(button(r.name, (): void => { quality = r.id; details(base); }, rarity === r));
    const slider: HTMLInputElement = node('input');
    slider.type = 'range';
    slider.min = String(base.minLevel);
    slider.max = String(content.player.xp.maxLevel);
    slider.value = String(Math.max(level, base.minLevel));
    const label: HTMLLabelElement = node('label');
    const caption: HTMLElement = node('span');
    label.append(caption, slider);
    const body: HTMLElement = node('div');
    function update(r: RarityDef, sync: boolean): void {
      const current: number = slider.valueAsNumber;
      caption.textContent = `Item level ${current}`;
      body.replaceChildren(inspect(content, base, { uid: 0, base: base.id, rarity: r.id, level: current, affixes: [], ledger: null }, false, summary));
      if (sync && browser.inspecting()) {
        const target: string = `?base=${base.id}&level=${current}&rarity=${r.id}`;
        if (location.search !== target) history.replaceState(null, '', target);
      }
    }
    slider.addEventListener('input', (): void => { level = slider.valueAsNumber; update(rarity, false); });
    slider.addEventListener('change', (): void => update(rarity, true));
    update(rarity, true);
    panel.replaceChildren(row, label, body);
  }

  function draw(): void {
    const slots: HTMLElement = node('div', '', 'slots');
    filters.replaceChildren(slots);
    slots.append(button('All slots', (): void => { slot = null; draw(); }, slot === null));
    for (const id of ITEM_SLOTS) slots.append(button(slotName(id), (): void => { slot = id; draw(); }, slot === id));
    filters.append(button('Legendary only', (): void => { legendary = !legendary; draw(); }, legendary));
    browser.filterCount(Number(slot !== null) + Number(legendary));
    const term: string = search.value.trim().toLowerCase();
    const results: ItemBaseDef[] = gear.filter((base): boolean => {
      if (base.slot === null || (slot !== null && base.slot !== slot) || (legendary && base.power === null)) return false;
      const words: string[] = [base.name, base.weaponKind ?? '', base.power?.text ?? '', slotName(base.slot)];
      for (const affix of content.affixes.values()) if (affix.slots.includes(base.slot)) words.push(affix.label, statLabel(affix.stat));
      return words.join(' ').toLowerCase().includes(term);
    });
    status.textContent = results.length === 0 ? 'No matches. Try a different search.' : `${results.length} of ${gear.length} items · All levels`;
    if (selected === undefined || !results.includes(selected)) selected = results[0];
    list.replaceChildren();
    panel.replaceChildren();
    browser.grid.hidden = results.length === 0;
    for (const base of results) {
      if (base.slot === null) continue;
      const pick: HTMLButtonElement = button('', (): void => {
        list.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed', 'false');
        pick.setAttribute('aria-pressed', 'true');
        selected = base;
        browser.open();
        details(base);
      }, selected === base);
      const name: HTMLElement = node('span', base.name);
      name.append(node('small', `${slotName(base.slot)} · Lv ${base.minLevel}${base.power === null ? '' : ' · Legendary'}`));
      if (base.power !== null) pick.className = 'legendary';
      pick.append(icon(base), name);
      list.append(pick);
    }
    if (selected !== undefined) details(selected);
    const active: Element | null = list.querySelector('[aria-pressed=true]');
    if (active instanceof HTMLElement) list.scrollTop = active.offsetTop;
  }
  if (selected !== undefined) browser.open();
  search.addEventListener('input', draw);
  draw();
}

const header: Element | null = document.querySelector('[data-site-header]');
if (header !== null) mountSiteHeader(header);
const root: HTMLElement | null = document.getElementById('gear-root');
if (root !== null) {
  const content: Content = loadContent();
  if (root.dataset['page'] === 'auction') market(root, content);
  else armory(root, content);
}
