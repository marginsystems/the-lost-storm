import { mountSiteHeader } from '../site/header.ts';
import { loadContent } from '../../sim/content/content.ts';
import { ITEM_SLOTS } from '../../sim/content/types.ts';
import type { Content, ItemBaseDef, ItemSlot, RarityDef } from '../../sim/content/types.ts';
import { slotName } from '../../sim/items.ts';
import { statLabel } from '../../sim/stat-text.ts';
import type { ItemInstance } from '../../sim/world/types.ts';
import type { DropdownChoice } from '../hud/dropdown.ts';
import { gearBrowser } from './browser.ts';
import type { GearBrowser } from './browser.ts';
import { field, picker, segments } from './controls.ts';
import { market } from './market.ts';
import { crossfade } from './motion.ts';
import { prices } from './prices.ts';
import { button, graded, icon, identity, implicitText, node, possible } from './view.ts';

const ANY: string = '';

function armory(root: HTMLElement, content: Content): void {
  const marketFor: (base: string) => HTMLElement = prices(content);
  const query: URLSearchParams = new URLSearchParams(location.search);
  const gear: ItemBaseDef[] = [...content.itemBases.values()].filter((base): boolean => base.slot !== null);
  const browser: GearBrowser = gearBrowser(root);
  const { list, panel, filters } = browser;
  const stage: HTMLElement = node('div', '', 'stage');
  list.append(stage);
  let slot: ItemSlot | null = null;
  let legendary: boolean = false;
  let selected: ItemBaseDef | undefined = gear.find((base): boolean => base.id === query.get('base'));
  let drawn: ItemBaseDef | undefined;
  const requested: number = Number(query.get('level'));
  let level: number = Number.isInteger(requested) ? Math.min(content.player.xp.maxLevel, Math.max(1, requested)) : 1;
  let quality: string = query.get('rarity') ?? 'rare';

  function details(base: ItemBaseDef): void {
    drawn = base;
    const choices: RarityDef[] = content.rarities.filter((r): boolean => r.powers === (base.power !== null));
    let rarity: RarityDef | undefined = choices.find((r): boolean => r.id === quality) ?? choices.at(-1);
    if (rarity === undefined) return;
    const slider: HTMLInputElement = node('input');
    slider.type = 'range';
    slider.min = String(base.minLevel);
    slider.max = String(content.player.xp.maxLevel);
    slider.value = String(Math.max(level, base.minLevel));
    const label: HTMLLabelElement = node('label');
    const caption: HTMLElement = node('span');
    label.append(caption, slider);
    const tune: HTMLElement = node('div', '', 'tune');
    if (choices.length > 1) {
      tune.append(segments('Rarity', choices.map((r: RarityDef): DropdownChoice => ({ value: r.id, label: r.name })), rarity.id, (value: string): void => {
        quality = value;
        rarity = choices.find((r): boolean => r.id === value) ?? rarity;
        crossfade(body, view());
        sync();
      }).element);
    }
    tune.append(label);
    const body: HTMLElement = node('div', '', 'live');
    const sample = (): ItemInstance => ({ uid: 0, base: base.id, rarity: rarity?.id ?? quality, level: slider.valueAsNumber, affixes: [], ledger: null });
    const view = (): HTMLElement => {
      const item: ItemInstance = sample();
      const { min, max, valueAsNumber } = slider;
      caption.textContent = `Level ${item.level}`;
      slider.style.setProperty('--fill', String((valueAsNumber - Number(min)) / Math.max(1, Number(max) - Number(min))));
      const part: HTMLElement = node('div', '', 'card');
      part.append(identity(content, base, item), node('p', implicitText(content, item, true), 'stats'));
      if (base.power !== null) part.append(node('p', base.power.text, 'power'));
      part.append(possible(content, base, item));
      return part;
    };
    const sync = (): void => {
      const target: string = `?base=${base.id}&level=${slider.value}&rarity=${rarity?.id ?? quality}`;
      if (browser.inspecting() && location.search !== target) history.replaceState(null, '', target);
    };
    slider.addEventListener('input', (): void => {
      level = slider.valueAsNumber;
      body.replaceChildren(view());
    });
    slider.addEventListener('change', sync);
    body.append(view());
    sync();
    const card: HTMLElement = node('div', '', 'card');
    card.append(tune, body, marketFor(base.id));
    crossfade(panel, card);
  }

  const search: HTMLInputElement = field('Search gear or stats');
  search.addEventListener('input', draw);
  const slots: readonly DropdownChoice[] = [{ value: ANY, label: 'All slots' }, ...ITEM_SLOTS.map((id: ItemSlot): DropdownChoice => ({ value: id, label: slotName(id) }))];
  filters.append(search);
  const slotPicker = picker(filters, root, 'Slot', slots, ANY, (value: string): void => {
    slot = ITEM_SLOTS.find((id: ItemSlot): boolean => id === value) ?? null;
    draw();
  });
  const grades = segments('Show', [{ value: 'all', label: 'All' }, { value: 'legendary', label: 'Legendary' }], 'all', (value: string): void => {
    legendary = value === 'legendary';
    draw();
  });
  filters.append(grades.element);

  function clear(): void {
    search.value = '';
    slot = null;
    legendary = false;
    slotPicker.select(ANY);
    grades.select('all');
    draw();
  }

  function draw(): void {
    const term: string = search.value.trim().toLowerCase();
    const results: ItemBaseDef[] = gear.filter((base): boolean => {
      if (base.slot === null || (slot !== null && base.slot !== slot) || (legendary && base.power === null)) return false;
      const words: string[] = [base.name, base.weaponKind ?? '', base.power?.text ?? '', slotName(base.slot)];
      for (const affix of content.affixes.values()) if (affix.slots.includes(base.slot)) words.push(affix.label, statLabel(affix.stat));
      return words.join(' ').toLowerCase().includes(term);
    });
    browser.say(`${results.length} of ${gear.length} items`);
    browser.top();
    root.toggleAttribute('data-bare', results.length === 0);
    if (results.length === 0) {
      const message: HTMLElement = node('div', '', 'note');
      message.append(node('p', 'No gear matches.'), button('Clear filters', clear));
      crossfade(stage, message);
      return;
    }
    if (selected === undefined || !results.includes(selected)) selected = results[0];
    const tiles: HTMLElement = node('div', '', 'tiles');
    for (const base of results) {
      if (base.slot === null) continue;
      const grade: RarityDef | undefined = base.power === null ? undefined : content.rarities.find((r): boolean => r.powers);
      const pick: HTMLButtonElement = button('', (): void => {
        tiles.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed', 'false');
        pick.setAttribute('aria-pressed', 'true');
        selected = base;
        browser.open();
        details(base);
      }, selected === base);
      const words: HTMLElement = node('span');
      const name: HTMLElement = grade === undefined ? node('span', base.name, 'name') : graded(base.name, grade, 'span');
      if (grade !== undefined) name.append(node('span', ` ${grade.name}`, 'unseen'));
      words.append(name, node('small', `${slotName(base.slot)} · Lv ${base.minLevel}`));
      pick.append(icon(base), words);
      tiles.append(pick);
    }
    crossfade(stage, tiles);
    if (selected !== undefined && selected !== drawn) details(selected);
    const active: Element | null = tiles.querySelector('[aria-pressed=true]');
    if (active instanceof HTMLElement && active.offsetTop + active.offsetHeight > list.clientHeight) list.scrollTop = active.offsetTop;
  }
  if (selected !== undefined) browser.open();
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
