import { COMPANY_CAST } from '../../sim/echo-lines.ts';
import type { Companion } from '../../sim/company.ts';
import type { Content, WeaponKind } from '../../sim/content/types.ts';
import { tacticPreference, type Tactics } from '../../sim/rl/echo-memory.ts';
import { key, t } from '../../sim/text/translate.ts';
import { el, label } from './dom.ts';

const STYLES: readonly (readonly [keyof Tactics, string, string])[] = [
  ['focus', key('Other targets'), key('Your target')],
  ['guard', key('Distant enemies'), key('Enemies near you')],
  ['near', key('Roam further'), key('Stay by you')],
  ['reach', key('Close in'), key('Use full reach')],
  ['flank', key('Attack beside you'), key('Attack from behind')],
];

const MIDPOINT = 50;

function position(value: number): number {
  return MIDPOINT * (1 + value);
}

function history(body: HTMLElement, member: Companion, content: Content): void {
  const team = member.team;
  if (team === undefined) return;
  if (team.pairs.length > 0) label('lesson-weapon', t('Teamwork'), body);
  for (const pair of team.pairs) {
    const ally = COMPANY_CAST.find((entry) => entry.id === pair.ally);
    if (ally === undefined) continue;
    const row = el('div', 'lesson-ends', body);
    label('', t(ally.name), row);
    const difference = pair.together - pair.apart;
    const tendency = Math.abs(difference) < 0.05 ? t('Flexible') : difference > 0 ? t('Focus fire') : t('Split targets');
    label('', t('{tactic} · {count}', { tactic: tendency, count: pair.samples }), row);
  }
  let shown = 0;
  for (const event of team.events) {
    const zone = content.zones.get(event.zone);
    const enemy = content.monsters.get(event.enemy);
    if (zone === undefined || enemy === undefined) continue;
    if (shown === 0) label('lesson-weapon', t('Recent memories'), body);
    const row = el('div', 'lesson-ends', body);
    label('', t('{enemy} · {zone}', { enemy: enemy.name, zone: zone.name }), row);
    label('', event.result === 'victory' ? t('Victory') : event.result === 'loss' ? t('Defeat') : t('Narrow escape'), row);
    shown += 1;
    if (shown === 3) break;
  }
}

export function companyLessons(parent: HTMLElement): (member: Companion, content: Content, kind: WeaponKind | null, weapon: string, color: string) => void {
  const sheet = el('details', 'company-lessons', parent);
  const header = el('summary', '', sheet);
  el('span', '', header).textContent = t('Fighting style');
  const counter = el('span', '', header);
  const body = el('div', '', sheet);
  return (member, content, kind, weapon, color): void => {
    const memory = member.memory;
    sheet.hidden = kind === null && member.team === undefined;
    sheet.style.setProperty('--echo', color);
    counter.textContent = t('Lessons · {count}', { count: memory?.lessons ?? 0 });
    body.replaceChildren();
    history(body, member, content);
    if (kind === null) return;
    if (memory === undefined) {
      label('company-note', t('Defeat enemies together to learn which tactics work.'), body);
      return;
    }
    label('lesson-weapon', weapon, body);
    if (memory.weapons[kind] === undefined) label('company-note', t('General habits only. No lessons with this weapon type yet.'), body);
    const prior = memory.checkpoint;
    const legend = el('div', 'lesson-legend', body);
    label('lesson-now', t('Now'), legend);
    if (prior !== undefined) label('lesson-then', prior.lessons === 0 ? t('At first') : t('Lesson {count}', { count: prior.lessons }), legend);
    for (const [name, left, right] of STYLES) {
      const value = position(tacticPreference(memory, kind, name));
      const before = prior === undefined ? undefined : position(tacticPreference(prior, kind, name));
      const row = el('div', 'lesson-row', body);
      const labels = el('div', 'lesson-ends', row);
      label('', t(left), labels);
      label('', t(right), labels);
      const track = el('div', 'lesson-track', row);
      track.setAttribute('role', 'meter');
      track.setAttribute('aria-label', t('{left} ↔ {right}', { left: t(left), right: t(right) }));
      track.setAttribute('aria-valuemin', '0');
      track.setAttribute('aria-valuemax', '100');
      track.setAttribute('aria-valuenow', String(Math.round(value)));
      if (before !== undefined) track.setAttribute('aria-valuetext', t('{before} → {now}', { before: Math.round(before), now: Math.round(value) }));
      const fill = el('div', 'lesson-fill', track);
      fill.style.left = Math.min(MIDPOINT, value) + '%';
      fill.style.width = Math.abs(value - MIDPOINT) + '%';
      if (before !== undefined) el('span', 'lesson-then', track).style.left = before + '%';
      el('span', 'lesson-now', track).style.left = value + '%';
    }
  };
}
