import type { World } from '../../sim/world/types.ts';
import type { SkillDef, ZoneDef } from '../../sim/content/types.ts';
import { buildOf, compareBuilds, deals, verdictParts } from '../../sim/item-verdict.ts';
import type { Build, Priority, Verdict, VerdictSubject } from '../../sim/item-verdict.ts';
import type { Threat } from '../../sim/threat.ts';
import { threatNear, zoneDamageMix } from '../../sim/threat.ts';
import { depthLevel } from '../../sim/world/run-state.ts';
import { t } from '../../sim/text/translate.ts';
import type { GearStepper } from './gear-stepper.ts';
import { createGearStepper } from './gear-stepper.ts';
import type { HudApi } from './hud-api.ts';

interface Focus {
  priority: Priority;
  attack: number | null;
}

export type Weigher = Pick<HudApi, 'world'>;

const choices: WeakMap<Weigher, Focus> = new WeakMap();

export function focusOf(api: Weigher): Focus {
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

const PRIORITIES: readonly Priority[] = ['balanced', 'damage', 'survival'];
const CHOICE_FROM: { readonly attacks: number } = { attacks: 2 };

export interface AttackChoice {
  readonly slot: number;
  readonly name: string;
}

export function attackChoices(skills: readonly (SkillDef | null)[]): readonly AttackChoice[] {
  const attacks: readonly AttackChoice[] = skills.flatMap((entry: SkillDef | null, slot: number): AttackChoice[] => (entry !== null && deals(entry) ? [{ slot, name: entry.name }] : []));
  return attacks.length < CHOICE_FROM.attacks ? [] : attacks;
}

export function nextAttack(attacks: readonly AttackChoice[], held: number | null): number | null {
  return attacks.find((attack: AttackChoice): boolean => attack.slot > (held ?? -1))?.slot ?? null;
}

export function focusControls(head: HTMLElement, api: HudApi, hide: () => void): () => void {
  const focus: Focus = focusOf(api);
  const mode: GearStepper = createGearStepper(head, (): void => {
    hide();
    focus.priority = PRIORITIES[(PRIORITIES.indexOf(focus.priority) + 1) % PRIORITIES.length] ?? 'balanced';
    refresh();
  });
  const skill: GearStepper = createGearStepper(head, (): void => {
    hide();
    focus.attack = nextAttack(attackChoices(api.world.player.skills), focus.attack);
    refresh();
  });
  const refresh = (): void => {
    const attacks: readonly AttackChoice[] = attackChoices(api.world.player.skills);
    const held: number = attacks.findIndex((attack: AttackChoice): boolean => attack.slot === focus.attack);
    if (held < 0) focus.attack = null;
    const names: readonly string[] = [t('Best skill'), ...attacks.map((attack: AttackChoice): string => attack.name)];
    mode.show(PRIORITIES.map((priority: Priority): string => focusName(priority)), PRIORITIES.indexOf(focus.priority), t('Compare gear for {focus}', { focus: focusName(focus.priority) }));
    skill.offer(attacks.length > 0);
    if (attacks.length > 0) skill.show(names, held + 1, t('Compare with {skill}', { skill: names[held + 1] ?? '' }));
  };
  refresh();
  return refresh;
}

export function subjectOf(api: Weigher, slot: number | null = focusOf(api).attack): VerdictSubject {
  const world: World = api.world;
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
