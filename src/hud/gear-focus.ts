import type { World } from '../../sim/world/types.ts';
import type { SkillDef, ZoneDef } from '../../sim/content/types.ts';
import { buildOf, compareBuilds, deals, verdictParts } from '../../sim/item-verdict.ts';
import type { Build, Priority, Verdict, VerdictSubject } from '../../sim/item-verdict.ts';
import type { Threat } from '../../sim/threat.ts';
import { threatNear, zoneDamageMix } from '../../sim/threat.ts';
import { depthLevel } from '../../sim/world/run-state.ts';
import { t } from '../../sim/text/translate.ts';
import { el } from './dom.ts';
import type { HudApi } from './hud-api.ts';

interface Focus {
  priority: Priority;
  attack: number | null;
}

const choices: WeakMap<HudApi, Focus> = new WeakMap();

export function focusOf(api: HudApi): Focus {
  const known: Focus | undefined = choices.get(api);
  if (known !== undefined) return known;
  const focus: Focus = { priority: 'balanced', attack: null };
  choices.set(api, focus);
  return focus;
}

export function focusName(priority: Priority): string {
  if (priority === 'damage') return t('Damage');
  if (priority === 'survival') return t('Survival');
  return t('Balanced');
}

export function focusControls(head: HTMLElement, api: HudApi, hide: () => void): () => void {
  const focus: Focus = focusOf(api);
  const mode: HTMLButtonElement = el('button', 'trade-sort gear-focus', head);
  const skill: HTMLButtonElement = el('button', 'trade-sort gear-focus', head);
  mode.type = skill.type = 'button';
  const refresh = (): void => {
    const chosen: SkillDef | null = focus.attack === null ? null : api.world.player.skills[focus.attack] ?? null;
    if (chosen === null || !deals(chosen)) focus.attack = null;
    const name: string = focusName(focus.priority);
    const attack: string = focus.attack === null || chosen === null ? t('Best skill') : chosen.name;
    if (mode.textContent !== name) {
      mode.textContent = name;
      mode.setAttribute('aria-label', t('Compare gear for {focus}', { focus: name }));
    }
    if (skill.textContent !== attack) {
      skill.textContent = attack;
      skill.setAttribute('aria-label', t('Compare with {skill}', { skill: attack }));
    }
  };
  mode.addEventListener('click', (): void => {
    hide();
    focus.priority = focus.priority === 'balanced' ? 'damage' : focus.priority === 'damage' ? 'survival' : 'balanced';
    refresh();
  });
  skill.addEventListener('click', (): void => {
    hide();
    const from: number = focus.attack ?? -1;
    const next: number = api.world.player.skills.findIndex((entry: SkillDef | null, index: number): boolean => index > from && entry !== null && deals(entry));
    focus.attack = next < 0 ? null : next;
    refresh();
  });
  refresh();
  return refresh;
}

export function subjectOf(api: HudApi): VerdictSubject {
  const world: World = api.world;
  const slot: number | null = focusOf(api).attack;
  return { ...world.player, ...(world.setAside === null ? { temper: world.run.temper } : {}), ...(slot === null ? {} : { attackSlot: slot }) };
}

export function trialThreat(world: World): Threat | null {
  const setup = world.zone.kind === 'town' ? world.run.last : world.run.active;
  if (setup === null || (world.zone.kind !== 'town' && setup.zone !== world.zone.id)) return null;
  const zone: ZoneDef | undefined = world.content.zones.get(setup.zone);
  if (zone === undefined) return null;
  return { zones: [{ id: zone.id, name: zone.name, level: depthLevel(world.content.runTable.depths, setup.depth), weight: 1, stormTier: zone.stormTier, ahead: false, mix: zoneDamageMix(world.content, zone) }] };
}

export function placeVerdict(api: HudApi, id: string): Verdict {
  const world: World = api.world;
  const subject: VerdictSubject = subjectOf(api);
  const before: Build = buildOf(world.content, subject, subject.equipped);
  const after: Build = buildOf(world.content, { ...subject, allocated: [...subject.allocated, id] }, subject.equipped);
  const threat: Threat = trialThreat(world) ?? threatNear(world.content, world.player.visited, world.zone, world.player.level);
  return compareBuilds(world.content, before, after, threat);
}

export function placePreview(api: HudApi, id: string): string | null {
  const parts: readonly string[] = verdictParts(placeVerdict(api, id));
  return parts.length === 0 ? null : t('With your gear · {changes}', { changes: parts.join(' · ') });
}
