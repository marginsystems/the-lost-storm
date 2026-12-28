import { Color, PointLight, Vector3, type Group, type Mesh, type Scene } from 'three';
import type { Content, SkillDef } from '../../sim/content/types.ts';
import type { Vec2 } from '../../sim/math.ts';
import { areaReach } from '../../sim/world/areas.ts';
import type { MinionState } from '../../sim/world/minion-types.ts';
import { minionShown } from '../../sim/world/minions.ts';
import type { World, WorldEvent } from '../../sim/world/types.ts';
import type { CharacterLibrary } from './character-loader.ts';
import { lightningLine } from './effect-shapes.ts';
import { createStrokes, type Strokes } from './effects-strokes.ts';
import { createTransients, type AddTransient, type Transients } from './effects-transients.ts';
import { createFlameTongues, type FlameTongues } from './flame-tongues.ts';
import { useStudioFloor } from './ground-decal.ts';
import { createMinionBodyMaker, type MinionBody, type MinionBodyMaker } from './minion-body.ts';
import { MINION_VIEWS, minionPose, striking } from './minion-views.ts';
import type { ParticleSystem } from './particles.ts';
import { spinContact } from './spin-fire.ts';
import { spinLight } from './skill-lights.ts';
import { createSkillAreas, type SkillAreas } from './skill-areas.ts';
import type { SkillEncounter } from '../../sim/world/skill-encounter.ts';
import { createSkillVolley, type SkillVolley } from './skill-volley.ts';
import { sprayInto, type Spray } from './spark-spray.ts';
import { surfWave } from './surf.ts';

const SHOW = {
  burst: 0.52,
  blink: 0.84,
  sweep: 316,
  glow: 3.6,
  bounce: 0.28,
  fall: 6.8,
  height: 1.12,
  sparkCount: 8,
  flameCount: 9,
  burstCount: 14,
  below: 0.85,
  bolt: 0.045,
  fade: 0.21,
  step: 0.7,
  sparks: { speed: { min: 0.8, max: 3.9 }, lift: { min: 1.7, max: 4 }, size: { min: 0.07, max: 0.19 } },
  embers: { speed: { min: 0.3, max: 1.8 }, lift: { min: 1, max: 2.3 }, size: { min: 0.21, max: 0.49 } },
} as const;

export interface SkillEffects {
  step(encounter: SkillEncounter, dt: number): void;
  clear(): void;
  dispose(): void;
}

function summon(world: World, scene: Scene, make: MinionBodyMaker, company: Map<number, MinionBody>, dt: number): void {
  for (const minion of world.minions) {
    let body: MinionBody | null | undefined = company.get(minion.id);
    if (body === undefined) {
      body = make(world, minion);
      if (body === null) continue;
      scene.add(body.view.rig.root);
      useStudioFloor(body.view.rig.root);
      company.set(minion.id, body);
    }
    const { view, ghost } = body;
    const shown: number = minionShown(minion);
    for (const event of world.events) {
      if (event.type !== 'minion_strike' || event.minionId !== minion.id) continue;
      const strike: string = minion.technique === undefined ? minion.def.look.strike : event.skill.animation;
      if (!view.startAction(strike, event.windup, event.skill.recovery)) view.startAction(minion.def.look.strike, event.windup, event.skill.recovery);
      ghost.rim.value = MINION_VIEWS.rimStrike;
    }
    ghost.rim.value += (MINION_VIEWS.rimRest - ghost.rim.value) * Math.min(1, dt * MINION_VIEWS.rimEase);
    ghost.dissolve.value = 1 - shown;
    view.rig.setOpacity(minion.def.look.opacity * shown);
    view.setShadowOpacity(minion.def.look.opacity * shown);
    view.sync(dt, minionPose(minion), { floor: 0, rise: 1, turnRate: MINION_VIEWS.turnRate, seen: true, striking: striking(minion) });
  }
  for (const [id, body] of company) {
    if (world.minions.some((minion: MinionState): boolean => minion.id === id)) continue;
    body.view.dispose();
    company.delete(id);
  }
}

export function createSkillEffects(scene: Scene, particles: ParticleSystem, library: CharacterLibrary, content: Content): SkillEffects {
  const effects: Transients = createTransients(scene);
  const add: AddTransient = (object: Mesh | Group, duration: number, tick: (t: number) => void, owner: number | null): void => {
    useStudioFloor(object);
    effects.add(object, duration, tick, owner);
  };
  const strokes: Strokes = createStrokes(add);
  const areas: SkillAreas = createSkillAreas(scene);
  const spray: Spray = sprayInto(particles);
  const fire: FlameTongues = createFlameTongues(scene);
  const light: PointLight = new PointLight(0xffffff, 0);
  const bounce: PointLight = new PointLight(0xffffff, 0);
  const color: Color = new Color();
  const make: MinionBodyMaker = createMinionBodyMaker(library, content, false);
  const company: Map<number, MinionBody> = new Map<number, MinionBody>();
  scene.add(light, bounce);
  const flash = (x: number, y: number, z: number, tint: Color, strength: number): void => {
    light.intensity = Math.min(SHOW.glow, strength);
    light.color.copy(tint);
    light.position.set(x, y, z);
    bounce.color.copy(tint);
    bounce.position.set(x, -SHOW.below, z);
  };
  const volley: SkillVolley = createSkillVolley(scene, particles, strokes.ring, spray, flash);

  const bolt = (skill: SkillDef, start: Vec2, end: Vec2): void => {
    const from: Vector3 = new Vector3(start.x, SHOW.height, start.z);
    const to: Vector3 = new Vector3(end.x, SHOW.height, end.z);
    color.set(skill.vfx.color);
    if (skill.vfx.lightning !== null) volley.kit.strike(from, to, color, skill.vfx.lightning, 0);
    else {
      const line = lightningLine(from, to, color, 0, SHOW.bolt);
      add(line, SHOW.fade, (t: number): void => { line.material.opacity = 1 - t; }, null);
    }
  };

  const impact = (event: Extract<WorldEvent, { type: 'skill_impact' }>, spins: boolean): void => {
    const { skill, direction } = event;
    const { delivery, vfx } = skill;
    const { x, z } = event.origin;
    const steel: boolean = event.team === 'player' && skill.damage.type === 'physical' && vfx.lightning === null;
    color.set(vfx.color);
    if (event.hits === 0) flash(x, SHOW.height, z, color, SHOW.glow * vfx.light);
    if (delivery.type === 'arc') {
      strokes.slash(x, z, direction, delivery.reach, delivery.arcDegrees, color, event.echo, steel);
    } else if (delivery.type === 'nova') {
      if (spins) return;
      if (vfx.style === 'slash') strokes.slash(x, z, direction, delivery.radius, SHOW.sweep, color, event.echo, steel);
      else if (vfx.water !== null) surfWave(add, x, z, delivery.radius, new Color(vfx.water.foam), color, SHOW.burst);
      else strokes.ring(x, z, delivery.radius, color, SHOW.burst);
    } else if (delivery.type === 'summon') {
      strokes.ring(x, z, SHOW.blink, color, SHOW.burst);
    }
  };

  const show = (event: WorldEvent, encounter: SkillEncounter): void => {
    if (event.type === 'skill_start' && event.skill.press?.type === 'charge') {
      const { x, z } = encounter.world.player.pos;
      strokes.gather(x, z, color.set(event.skill.vfx.color), encounter.plan.windup);
    } else if (event.type === 'skill_impact') {
      impact(event, encounter.plan.spins && event.actorId === encounter.world.player.id);
    } else if (event.type === 'damage') {
      const { x, z } = event.pos;
      const { vfx } = event.skill;
      color.set(vfx.color);
      if (event.skill.element === 'fire') fire.spray(x, 0, z, color, SHOW.flameCount, SHOW.embers);
      if (event.burn) return;
      spinContact(event, spray, fire.spray);
      flash(x, SHOW.height, z, color, SHOW.glow * vfx.light);
      if (event.skill.delivery.type === 'projectile') return;
      spray(x, SHOW.height, z, color, vfx.impact?.sparks ?? SHOW.sparkCount, SHOW.sparks);
      if (vfx.lightning !== null && event.skill.delivery.type !== 'chain' && event.skill.delivery.type !== 'beam') {
        volley.kit.skyStrike(x, z, color, vfx.lightning, SHOW.blink, vfx.impact, vfx.light, 0);
      }
    } else if (event.type === 'chain') {
      for (const [index, to] of event.points.entries()) {
        const from: Vec2 | undefined = event.points[index - 1];
        if (from !== undefined) bolt(event.skill, from, to);
      }
    } else if (event.type === 'beam') {
      bolt(event.skill, event.from, event.to);
    } else if (event.type === 'blink' && event.skill.delivery.type === 'blink') {
      color.set(event.skill.vfx.color);
      spray(event.from.x, SHOW.height, event.from.z, color, SHOW.burstCount, SHOW.sparks);
      strokes.ring(event.to.x, event.to.z, event.skill.delivery.radius, color, SHOW.burst);
    } else if (event.type === 'hazard') {
      const { pos, radius, skill, delay } = event.hazard;
      color.set(skill.vfx.color);
      if (event.burst) strokes.ring(pos.x, pos.z, radius, color, SHOW.burst);
      else strokes.mark(pos.x, pos.z, radius, color, delay);
    } else if (event.type === 'area' && event.stage !== 'end') {
      const area = event.area;
      const { delivery, vfx } = area.skill;
      if (delivery.type !== 'area') return;
      color.set(vfx.color);
      if (delivery.length === 0 && delivery.radius > 0) strokes.ring(area.pos.x, area.pos.z, areaReach(area, delivery), color, SHOW.burst);
      if (area.skill.element !== 'fire') return;
      for (const lane of [area, ...(area.fork?.arms ?? [])]) {
        for (let at: number = 0; at <= lane.reach; at += SHOW.step) {
          fire.spray(lane.pos.x + lane.toward.x * at, 0, lane.pos.z + lane.toward.z * at, color, SHOW.flameCount, SHOW.embers);
        }
      }
    }
  };

  const clear = (): void => {
    effects.clear();
    volley.clear();
    areas.clear();
    fire.clear();
    light.intensity = 0;
    bounce.intensity = 0;
    for (const body of company.values()) body.view.dispose();
    company.clear();
  };
  return {
    clear,
    step(encounter: SkillEncounter, dt: number): void {
      const { world } = encounter;
      light.intensity *= Math.exp(-SHOW.fall * dt);
      for (const event of world.events) show(event, encounter);
      const flame = spinLight(world.player);
      if (flame !== undefined) flash(flame.x, flame.y, flame.z, color.set(flame.color), flame.strength);
      if (world.minions.length > 0 || company.size > 0) summon(world, scene, make, company, dt);
      areas.step(world, dt);
      volley.step(world, dt);
      bounce.intensity = light.intensity * SHOW.bounce;
      effects.update(dt);
      fire.update(dt, world.time);
    },
    dispose(): void {
      clear();
      volley.dispose();
      fire.mesh.geometry.dispose();
      fire.mesh.material.dispose();
      fire.mesh.removeFromParent();
      light.removeFromParent();
      bounce.removeFromParent();
    },
  };
}
