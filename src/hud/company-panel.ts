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

export function companyPanel(parent: HTMLElement, context: HudContext): () => void {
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
    el('span', '', tab);
    return tab;
  });
  const itemRow = (container: HTMLElement, member: Companion, item: ItemInstance, returning: boolean): void => {
    const slot = companySlot(content, item);
    if (slot === null) return;
    const verb: string = returning ? t('Return') : member.gear[slot] === null ? t('Equip') : t('Swap');
    const row: HTMLButtonElement = button(container, 'company-item', '', (): void => {
      tooltip.hide();
      api.send({ type: 'company_gear', member: selected, uid: item.uid, action: returning ? 'return' : 'wear' });
    });
    const plate: HTMLElement = el('span', 'cell-item filled', row);
    setPicture(plate, api.itemImage(item), baseOf(content, item));
    setPlate(plate, rarityOf(content, item));
    const text: HTMLElement = el('span', 'company-item-copy', row);
    el('small', '', text).textContent = t('{slot} · Lv. {level}', { slot: slotName(slot), level: item.level });
    el('span', '', text).textContent = itemName(content, item);
    el('span', 'company-verb', row).textContent = verb;
    attachTooltip(tooltip, row, (): HTMLElement => {
      const next: CompanyStats = companyStats(content, { ...member, gear: { ...member.gear, [slot]: returning ? null : item } });
      const card: HTMLDivElement = el('div', 'tip', null);
      const title: HTMLElement = label('tip-title', itemName(content, item), card);
      title.style.color = rarityOf(content, item).color;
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
    const worn: HTMLElement = el('div', 'company-worn', detail);
    for (const slot of COMPANY_SLOTS) {
      const item: ItemInstance | null = member.gear[slot];
      if (item !== null) itemRow(worn, member, item, true);
      else label('company-empty', slotName(slot), worn);
    }
    label('company-heading', t('From your bag'), detail);
    const choices: HTMLElement = el('div', 'company-choices', detail);
    for (const item of player.inventory) if (item !== null && companySlot(content, item) !== null && !context.sale.uids().includes(item.uid)) itemRow(choices, member, item, false);
    if (choices.childElementCount === 0) label('company-note', t('Keep an identified weapon, helm, chest piece or charm in your bag to equip it here.'), choices);
    label('company-note', t('Echoes earn XP for damage when enemies fall. Gear adds power by level and rarity. Only damage, attack speed and critical chance bonuses carry over in part.'), detail);
    label('company-note', t('Cast Echo Company in the Hideout and they’ll stay until you leave.'), detail);
  };
  return refresh;
}
