import type { SkillDef } from '../../sim/content/types.ts';
import type { MonsterState, World } from '../../sim/world/types.ts';
import { shapedHere } from '../../sim/world/run-state.ts';
import { t } from '../../sim/text/translate.ts';
import { el, label, setClass, setText } from './dom.ts';
import { monsterInfo, rankPlate } from './monster-info.ts';
import type { MonsterInfo, MonsterLine } from './monster-info.ts';
import { baseHit, lifePercent, targetLifeReadout } from './target-info.ts';
import type { BaseHit } from './target-info.ts';

function texts(lines: readonly MonsterLine[], kind: 'resist' | 'weak' | 'state'): string {
  return lines.flatMap((line: MonsterLine): string[] => (line.kind === kind ? [line.text] : [])).join(' · ');
}

function fillInfo(info: HTMLDivElement, lines: readonly MonsterLine[]): void {
  const body: HTMLDivElement = el('div', 'target-info-body', null);
  const states: string = texts(lines, 'state');
  if (states.length > 0) label('target-info-state', states, body);
  for (const line of lines) {
    if (line.kind !== 'ability') continue;
    const row: HTMLDivElement = el('div', 'target-info-ability', body);
    const head: HTMLDivElement = el('div', 'target-info-ability-head', row);
    label('target-info-name', line.name, head);
    if (line.tags.length > 0) label('target-info-tags', line.tags, head);
    if (line.effect.length > 0) label('target-info-effect', line.effect, row);
  }
  const resists: string = texts(lines, 'resist');
  const weak: string = texts(lines, 'weak');
  if (resists.length > 0) label('target-info-resist', resists, body);
  if (weak.length > 0) label('target-info-weak', weak, body);
  info.replaceChildren(body);
}

interface Readout {
  readonly details: HTMLElement;
  held(): boolean;
  update(world: World, monster: MonsterState | null): void;
}

export function createReadout(element: HTMLElement): Readout {
  const head = el('div', 'target-head', null);
  element.prepend(head);
  const name = el('span', element.classList.contains('hud-boss') ? 'boss-name' : 'target-name', head);
  const level = el('small', 'target-level', head);
  const hit = el('span', 'target-hit', head);
  const life = el('span', 'target-life', head);
  life.setAttribute('role', 'meter');
  life.setAttribute('aria-label', t('Life'));
  life.setAttribute('aria-valuemax', '100');
  const button = el('button', 'target-inspect', head);
  button.type = 'button';
  button.setAttribute('aria-label', t('Monster details'));
  button.setAttribute('aria-expanded', 'false');
  const details = el('div', 'target-info', element);
  details.tabIndex = 0;
  const summary = el('div', 'target-info-summary', details);
  const full = label('target-info-name', '', summary);
  const vitality = el('div', 'target-info-life', summary);
  label('target-life-label', t('Life'), vitality);
  const amount = el('span', 'target-life-value', vitality);
  const attack = label('target-info-hit', '', details);
  const mods = label('target-info-state', '', details);
  const lines = el('div', '', details);
  let open: boolean = false;
  let current: MonsterState | null = null;
  let skill: SkillDef | undefined;
  let facts: MonsterInfo | null = null;
  let lastPercent: number = -1;
  let low: number = -1;
  let high: number = -1;

  function expand(value: boolean): void {
    if (open === value) return;
    open = value;
    button.setAttribute('aria-expanded', String(open));
    setClass(details, 'visible', open);
    if (open) details.scrollTop = 0;
  }

  button.addEventListener('click', (event: MouseEvent): void => {
    event.stopPropagation();
    expand(!open);
  });
  element.addEventListener('keydown', (event: KeyboardEvent): void => {
    if (event.key === 'Escape') expand(false);
  });
  element.addEventListener('focusout', (event: FocusEvent): void => {
    if (!(event.relatedTarget instanceof Node) || !element.contains(event.relatedTarget)) expand(false);
  });

  return {
    details,
    held(): boolean {
      return open || button.matches(':hover, :focus-visible');
    },
    update(world: World, monster: MonsterState | null): void {
      if (monster !== current) {
        expand(false);
        current = monster;
        facts = null;
        skill = undefined;
        if (monster !== null) {
          const plate = rankPlate(world.content, monster.def);
          setText(name, monster.def.name, true);
          name.style.color = plate.color ?? '';
          setText(level, t('Level {level}', { level: monster.level }), false);
          setText(full, t('{name} · Level {level}', { name: monster.def.name, level: monster.level }), false);
          setText(mods, plate.mods, false);
          hit.hidden = true;
          attack.textContent = '';
        }
      }
      if (monster === null) return;
      const percent: number = lifePercent(monster.life, monster.maxLife);
      if (percent !== lastPercent) {
        lastPercent = percent;
        life.setAttribute('aria-valuenow', String(percent));
        setText(life, t('{value}%', { value: percent }), !life.classList.contains('tick'));
      }
      setClass(element, 'in-descent', shapedHere(world) !== null && world.runTrial?.zone === world.zone.id && !world.runTrial.cleared);
      const next = monster.action?.skill ?? monster.nextSkill ?? world.content.skills.get(monster.def.skill);
      if (next !== skill || low !== monster.damageMin || high !== monster.damageMax) {
        skill = next;
        low = monster.damageMin;
        high = monster.damageMax;
        const value: BaseHit | null = skill === undefined ? null : baseHit(low, high, skill.damage, monster.def.element);
        hit.hidden = value === null;
        if (value !== null && skill !== undefined) {
          hit.dataset['range'] = value.range;
          hit.dataset['type'] = value.type;
          setText(hit, t('{type} {range}', { type: value.label, range: value.range }), true);
          setText(attack, t('{skill} · Base hit before defences: {range} · {types}', {
            skill: skill.name,
            range: value.range,
            types: value.split.length > 0 ? value.split : value.label,
          }), false);
        } else attack.textContent = '';
      }
      if (!open) return;
      setText(amount, targetLifeReadout(monster.life, monster.maxLife), !amount.classList.contains('tick'));
      const info = monsterInfo(facts, world, monster);
      if (facts !== info) fillInfo(lines, info.lines);
      facts = info;
    },
  };
}
