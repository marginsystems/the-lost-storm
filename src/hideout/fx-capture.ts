import type { SkillDef } from '../../sim/content/types.ts';
import type { World, WorldEvent } from '../../sim/world/types.ts';
import { LIVE_ZONE } from '../backend/live-protocol.ts';
import { HIDEOUT_FX_LIMITS } from './fx-protocol.ts';
import type { HideoutFxPayload } from './fx-protocol.ts';

export interface FxCaptureState {
  travelSkill: string | null;
}

export function createFxCaptureState(): FxCaptureState {
  return { travelSkill: null };
}

function clampedScale(actual: number, base: number): number | undefined {
  if (base <= 0) return undefined;
  const ratio: number = actual / base;
  if (!Number.isFinite(ratio) || Math.abs(ratio - 1) < 0.02) return undefined;
  return Math.min(HIDEOUT_FX_LIMITS.maxScale, Math.max(HIDEOUT_FX_LIMITS.minScale, ratio));
}

function impactScale(skill: SkillDef, base: SkillDef | undefined): number | undefined {
  if (base === undefined) return undefined;
  if (skill.delivery.type === 'nova' && base.delivery.type === 'nova') return clampedScale(skill.delivery.radius, base.delivery.radius);
  if (skill.delivery.type === 'arc' && base.delivery.type === 'arc') return clampedScale(skill.delivery.reach, base.delivery.reach);
  return undefined;
}

function areaRadiusScale(skill: SkillDef, base: SkillDef | undefined): number | undefined {
  if (base === undefined || skill.delivery.type !== 'area' || base.delivery.type !== 'area') return undefined;
  return clampedScale(skill.delivery.radius, base.delivery.radius);
}

export function captureHideoutFx(world: World, events: readonly WorldEvent[], state: FxCaptureState): readonly HideoutFxPayload[] {
  if (world.zone.id !== LIVE_ZONE) {
    state.travelSkill = null;
    return [];
  }
  const player = world.player;
  const out: HideoutFxPayload[] = [];
  for (const event of events) {
    if (event.type === 'skill_start') {
      if (event.actorId !== player.id) continue;
      const base: SkillDef | undefined = world.content.skills.get(event.skill.form);
      const anim: string | undefined = base !== undefined && event.skill.animation !== base.animation ? event.skill.animation : undefined;
      out.push({
        kind: 'skill_start',
        skill: event.skill.form,
        ...(anim === undefined ? {} : { anim }),
        x: player.pos.x,
        z: player.pos.z,
        dirX: event.direction.x,
        dirZ: event.direction.z,
        windup: event.windup,
        recovery: event.recovery,
      });
      if (event.skill.press?.type === 'travel') state.travelSkill = event.skill.form;
    } else if (event.type === 'skill_impact') {
      if (event.actorId !== player.id) continue;
      const base: SkillDef | undefined = world.content.skills.get(event.skill.form);
      const areaScale: number | undefined = impactScale(event.skill, base);
      out.push({
        kind: 'skill_impact',
        skill: event.skill.form,
        x: event.origin.x,
        z: event.origin.z,
        dirX: event.direction.x,
        dirZ: event.direction.z,
        ...(event.echo ? { echo: true } : {}),
        ...(areaScale === undefined ? {} : { areaScale }),
      });
    } else if (event.type === 'skill_interrupt') {
      if (event.actorId === player.id) {
        out.push({ kind: 'action_end', reason: 'interrupt' });
        state.travelSkill = null;
      }
    } else if (event.type === 'channel_end') {
      if (event.actorId === player.id) out.push({ kind: 'action_end', reason: 'channel', skill: event.skill.form });
    } else if (event.type === 'blink') {
      if (event.actorId === player.id) {
        out.push({
          kind: 'blink',
          skill: event.skill.form,
          fromX: event.from.x,
          fromZ: event.from.z,
          toX: event.to.x,
          toZ: event.to.z,
          facing: player.facing,
        });
      }
    } else if (event.type === 'beam') {
      if (event.actorId === player.id) {
        out.push({ kind: 'beam', skill: event.skill.form, fromX: event.from.x, fromZ: event.from.z, toX: event.to.x, toZ: event.to.z });
      }
    } else if (event.type === 'chain') {
      if (event.actorId === player.id) {
        for (let index: number = 0; index + 1 < event.points.length; index += 1) {
          const from = event.points[index];
          const to = event.points[index + 1];
          if (from !== undefined && to !== undefined) {
            out.push({ kind: 'chain', skill: event.skill.form, fromX: from.x, fromZ: from.z, toX: to.x, toZ: to.z });
          }
        }
      }
    } else if (event.type === 'projectile_spawn') {
      const projectile = event.projectile;
      if (projectile.ownerId !== player.id || projectile.skill.delivery.type !== 'projectile') continue;
      out.push({
        kind: 'projectile',
        skill: projectile.skill.form,
        fromX: projectile.from.x,
        fromZ: projectile.from.z,
        dirX: projectile.direction.x,
        dirZ: projectile.direction.z,
        range: Math.max(HIDEOUT_FX_LIMITS.minRange, projectile.distanceLeft),
        speed: projectile.skill.delivery.speed,
        ...(projectile.echo ? { echo: true } : {}),
      });
    } else if (event.type === 'area') {
      if (event.stage !== 'start' || event.area.ownerId !== player.id) continue;
      const base: SkillDef | undefined = world.content.skills.get(event.area.skill.form);
      const radiusScale: number | undefined = areaRadiusScale(event.area.skill, base);
      out.push({
        kind: 'area',
        skill: event.area.skill.form,
        x: event.area.pos.x,
        z: event.area.pos.z,
        dirX: event.area.toward.x,
        dirZ: event.area.toward.z,
        reach: event.area.reach,
        duration: Math.max(HIDEOUT_FX_LIMITS.minDuration, event.area.timeLeft),
        ...(radiusScale === undefined ? {} : { radiusScale }),
      });
    } else if (event.type === 'minion_rise') {
      const minion = world.minions.find((candidate): boolean => candidate.id === event.minionId);
      if (minion !== undefined && minion.ownerId === player.id) {
        out.push({ kind: 'summon', skill: minion.calledBy, lifetime: minion.lifetime, slot: minion.slot, x: event.pos.x, z: event.pos.z });
      }
    } else if (event.type === 'flask_used') {
      out.push({ kind: 'flask', resource: event.resource, x: event.pos.x, z: event.pos.z });
    } else if (event.type === 'level_up') {
      if (event.hero === player.id) out.push({ kind: 'level_up', x: player.pos.x, z: player.pos.z });
    } else if (event.type === 'portal') {
      if (event.stage === 'arrived' && event.zone === LIVE_ZONE) out.push({ kind: 'portal', x: event.pos.x, z: event.pos.z });
    }
  }
  const activeTravel: string | null = player.action?.skill.press?.type === 'travel' ? player.action.skill.form : null;
  if (state.travelSkill !== null && activeTravel === null) {
    out.push({ kind: 'action_end', reason: 'travel', skill: state.travelSkill });
    state.travelSkill = null;
  } else if (activeTravel !== null) {
    state.travelSkill = activeTravel;
  }
  return out;
}
