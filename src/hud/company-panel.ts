import type { ItemSlot } from '../../sim/content/types.ts';
import { ECHO_LOOKS } from '../shade/appearance.ts';
import { COMPANY_SLOTS, companySlot, companyStats, type Companion, type CompanyStats } from '../../sim/company.ts';
import { COMPANY_CAST } from '../../sim/echo-lines.ts';
import { baseOf, itemName, rarityOf, slotName } from '../../sim/items.ts';
import { t } from '../../sim/text/translate.ts';
import type { ItemInstance } from '../../sim/world/types.ts';
import type { HudContext } from './context.ts';
import { el, label } from './dom.ts';
import { setPlate } from './item-art/plate.ts';
import { setPicture } from './item-picture.ts';
import { attachTooltip } from './tooltip.ts';

const DISPLAY = { percent: 100, precision: 1 } as const;

function bonus(value: number): string {
  return t('+{value}%', { value: Number((value * DISPLAY.percent).toFixed(DISPLAY.precision)) });
}

function button(parent: HTMLElement, style: string, name: string, action: () => void): HTMLButtonElement {
  const node: HTMLButtonElement = el('button', style, parent);
  node.type = 'button';
  node.textContent = name;
  node.addEventListener('click', action);
  return node;
}

export function companyPanel(parent: HTMLElement, context: HudContext, titles: Readonly<Record<ItemSlot, string>>): () => void {
  const { api, tooltip } = context;
  const { content } = api.world;
  const toggle: HTMLButtonElement = button(parent, 'company-toggle', t('Echoes'), (): void => {
    tooltip.hide();
    parent.classList.toggle('show-company');
    parent.scrollTop = 0;
    refresh();
  });
  const panel: HTMLDivElement = el('div', 'company-sheet', parent);
  const tabs: HTMLDivElement = el('div', 'company-tabs', panel);
  const detail: HTMLDivElement = el('div', 'company-detail', panel);
  let selected: number = 0;
  const names: HTMLButtonElement[] = COMPANY_CAST.map((member, index: number): HTMLButtonElement => {
    const tab: HTMLButtonElement = button(tabs, 'company-member', t(member.name), (): void => {
      tooltip.hide();
      selected = index;
      refresh();
    });
    const look = ECHO_LOOKS[index];
    if (look !== undefined) tab.style.setProperty('--echo', look.color);
    el('span', '', tab);
    return tab;
  });
  const itemCell = (container: HTMLElement, member: Companion, item: ItemInstance, returning: boolean): void => {
    const slot = companySlot(content, item);
    if (slot === null) return;
    const verb: string = returning ? t('Return') : member.gear[slot] === null ? t('Equip') : t('Swap');
    const row: HTMLButtonElement = button(container, returning ? 'cell big company-item' : 'cell company-item', '', (): void => {
      tooltip.hide();
      api.send({ type: 'company_gear', member: selected, uid: item.uid, action: returning ? 'return' : 'wear' });
    });
    const plate: HTMLElement = el('span', 'cell-item filled', row);
    setPicture(plate, api.itemImage(item), baseOf(content, item));
    setPlate(plate, rarityOf(content, item));
    row.setAttribute('aria-label', t('{action} {name} · {slot} · Lv. {level}', { action: verb, name: itemName(content, item), slot: slotName(slot), level: item.level }));
    row.addEventListener('contextmenu', (event: MouseEvent): void => {
      event.preventDefault();
      row.click();
    });
    attachTooltip(tooltip, row, (): HTMLElement => {
      const next: CompanyStats = companyStats(content, { ...member, gear: { ...member.gear, [slot]: returning ? null : item } });
      const card: HTMLDivElement = el('div', 'tip', null);
      const title: HTMLElement = label('tip-title', itemName(content, item), card);
      title.style.color = rarityOf(content, item).color;
      label('tip-line', t('{action} · {slot} · Lv. {level}', { action: verb, slot: slotName(slot), level: item.level }), card);
      label('tip-sub', returning ? t('After returning to bag') : t('After equipping'), card);
      label('tip-line', t('Damage {value}', { value: bonus(next.damage) }), card);
      label('tip-line', t('Attack speed {value}', { value: bonus(next.speed) }), card);
      label('tip-line', t('Critical chance {value}', { value: bonus(next.crit) }), card);
      return card;
    });
  };
  const refresh = (): void => {
    if (api.world.service !== null) parent.classList.remove('show-company');
    toggle.hidden = api.world.service !== null;
    const active: boolean = parent.classList.contains('show-company');
    toggle.setAttribute('aria-expanded', String(active));
    toggle.textContent = active ? t('Back to equipment') : t('Echoes');
    if (!active) return;
    const { player } = api.world;
    const member: Companion | undefined = player.company[selected];
    if (member === undefined) return;
    const stats: CompanyStats = companyStats(content, member);
    names.forEach((name: HTMLButtonElement, index: number): void => {
      name.setAttribute('aria-pressed', String(selected === index));
      const fighter: Companion | undefined = player.company[index];
      if (fighter !== undefined && name.lastElementChild !== null) name.lastElementChild.textContent = t('Lv. {level}', { level: companyStats(content, fighter).level });
    });
    detail.replaceChildren();
    const xp: string = stats.needed === 0 ? t('Max level') : t('{xp} / {needed} XP', { xp: stats.progress, needed: stats.needed });
    label('company-xp', xp, detail);
    const meter: HTMLElement = el('div', 'company-meter', detail);
    el('div', '', meter).style.width = `${stats.needed === 0 ? DISPLAY.percent : stats.progress * DISPLAY.percent / stats.needed}%`;
    const numbers: HTMLElement = el('div', 'company-numbers', detail);
    const stat = (name: string, value: string): void => {
      const field: HTMLElement = label('', name, numbers);
      el('strong', '', field).textContent = value;
    };
    stat(t('Damage'), bonus(stats.damage));
    stat(t('Attack speed'), bonus(stats.speed));
    stat(t('Crit chance'), bonus(stats.crit));
    label('company-record', t('{kills} kills · {damage} damage dealt', { kills: member.kills, damage: member.damage }), detail);
    const skill = Array.from(content.skills.values()).find((entry): boolean => entry.delivery.type === 'summon' && entry.delivery.companyHome !== undefined);
    const equipped: boolean = skill !== undefined && player.bar.includes(skill.id);
    const learned: boolean = skill !== undefined && player.learned.includes(skill.id);
    label('company-skill', equipped ? t('Echo Company · On your bar') : learned ? t('Put Echo Company on your bar to fight with all four.') : t('Learn Echo Company at The First Echo to fight with all four.'), detail);
    const worn: HTMLElement = el('div', 'equip-row company-worn', detail);
    for (const slot of COMPANY_SLOTS) {
      const holder: HTMLElement = el('div', 'equip', worn);
      holder.style.gridArea = slot;
      const item: ItemInstance | null = member.gear[slot];
      if (item !== null) itemCell(holder, member, item, true);
      else el('div', 'cell big company-empty', holder);
      label('equip-name', t(titles[slot]), holder);
    }
    label('company-heading', t('Bag · Select an item to equip or return it'), detail);
    const choices: HTMLElement = el('div', 'inv-grid', detail);
    for (const item of player.inventory) {
      if (item !== null && companySlot(content, item) !== null && !context.sale.uids().includes(item.uid)) {
        itemCell(choices, member, item, false);
        continue;
      }
      const cell: HTMLElement = el('div', 'cell company-empty', choices);
      if (item === null) continue;
      const plate: HTMLElement = el('span', 'cell-item filled', cell);
      setPicture(plate, api.itemImage(item), baseOf(content, item));
      setPlate(plate, rarityOf(content, item));
    }
    label('company-note', t('In the Hideout, Echo Company or Call the Shades brings all four until you leave. Outside, Call the Shades summons temporary shades.'), detail);
    label('company-note', t('Echoes earn XP for damage when enemies fall. Gear adds power by level and rarity. Only damage, attack speed and critical chance bonuses carry over in part.'), detail);
  };
  return refresh;
}
