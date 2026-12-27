import { Color, PointLight, Vector3, type Scene } from 'three';
import type { SkillDef } from '../../sim/content/types.ts';
import { directionOf, type Vec2 } from '../../sim/math.ts';
import type { PlayerState, World } from '../../sim/world/types.ts';
import { ACTOR } from './actor-view.ts';
import { createAuraRibbons, type AuraRibbons } from './aura-ribbons.ts';
import type { CharacterLibrary } from './character-loader.ts';
import { createStrokes, type Strokes } from './effects-strokes.ts';
import { createTransients, type Transients } from './effects-transients.ts';
import { createFlameTongues, type FlameTongues } from './flame-tongues.ts';
import { createGhostWaves, type GhostWaves } from './ghost-wave.ts';
import { useStudioFloor } from './ground-decal.ts';
import { createMinionBodyMaker, type MinionBody, type MinionBodyMaker } from './minion-body.ts';
import type { ParticleSystem } from './particles.ts';
import { REHEARSAL, type Rehearsal } from './skill-rehearsal.ts';
import { previewBolt, previewVolley } from './skill-volley.ts';
import { sprayInto, type Spray } from './spark-spray.ts';
import { surfWave } from './surf.ts';

const SHOW = {
  burst: 0.52,
  blink: 0.84,
  target: 1.12,
  radius: 1.76,
  sweep: 316,
  beam: 2.37,
  pulse: 0.28,
  glow: 3.6,
  bounce: 0.28,
  fall: 6.8,
  rise: 0.3,
  stagger: 0.12,
  spread: 3.4,
  height: 1.12,
  inward: 0.3,
  repeatStrength: 0.54,
  sparkCount: 8,
  flameCount: 9,
  beamCount: 6,
  burstCount: 14,
  fenceSpeed: 6,
  stormSpeed: 8,
  laneStart: 0.5,
  front: 0.7,
  below: 0.85,
  sparks: { speed: { min: 0.8, max: 3.9 }, lift: { min: 1.7, max: 4 }, size: { min: 0.07, max: 0.19 } },
  embers: { speed: { min: 0.3, max: 1.8 }, lift: { min: 1, max: 2.3 }, size: { min: 0.21, max: 0.49 } },
} as const;

export interface SkillEffects {
  step(plan: Rehearsal, hero: PlayerState, previous: number, elapsed: number, dt: number): void;
  clear(): void;
  dispose(): void;
}

function crossed(previous: number, now: number, at: number): boolean {
  return previous < at && now >= at;
}

function repeats(skill: SkillDef, age: number, dt: number, duration: number): boolean {
  const interval: number = skill.press?.type === 'channel' ? skill.press.interval : SHOW.pulse;
  return age >= 0 && age < duration && Math.floor(age / interval) > Math.floor((age - dt) / interval);
}

export function createSkillEffects(scene: Scene, particles: ParticleSystem, library: CharacterLibrary, world: World): SkillEffects {
  const effects: Transients = createTransients(scene);
  const strokes: Strokes = createStrokes(effects.add);
  const spray: Spray = sprayInto(particles);
  const waves: GhostWaves = createGhostWaves({ parent: scene, spray });
  const fire: FlameTongues = createFlameTongues(scene);
  const light: PointLight = new PointLight(0xffffff, 0);
  const bounce: PointLight = new PointLight(0xffffff, 0);
  const color: Color = new Color();
  const make: MinionBodyMaker = createMinionBodyMaker(library, world.content, false);
  const company: MinionBody[] = [];
  scene.add(light, bounce);
  let aura: AuraRibbons | null = null;
  let time: number = 0;

  const summon = (skill: SkillDef, hero: PlayerState, dt: number, age: number): void => {
    const { delivery } = skill;
    if (delivery.type !== 'summon') return;
    const def = world.content.minions.get(delivery.minion);
    if (def === undefined) return;
    for (let i: number = 0; i < delivery.count; i += 1) {
      const since: number = age - i * SHOW.stagger;
      if (since < 0) break;
      const x: number = SHOW.spread * (i / Math.max(1, delivery.count - 1) - 0.5);
      const z: number = Math.abs(x) - SHOW.target;
      const facing: number = -x * SHOW.inward;
      let body: MinionBody | undefined = company[i];
      if (body === undefined) {
        const made: MinionBody | null = make(world, { def, ownerId: hero.id, member: i, facing, ...(delivery.companyHome === undefined ? {} : { companyHome: delivery.companyHome }) });
        if (made === null) return;
        scene.add(made.view.rig.root);
        company.push(made);
        body = made;
      }
      const shown: number = Math.max(0, Math.min(1, since / SHOW.rise, (REHEARSAL.area - age) / SHOW.rise));
      const { view, ghost } = body;
      ghost.dissolve.value = 1 - shown;
      view.rig.setOpacity(def.look.opacity * shown);
      view.setShadowOpacity(shown);
      view.sync(dt, { pos: { x, z }, facing, motion: 'still', gait: 0, knockTime: 0, busy: false, held: false, beat: null, deadTime: 0 }, { floor: 0, rise: shown, turnRate: ACTOR.turnRate, seen: true });
    }
  };

  const cast = (plan: Rehearsal, hero: PlayerState, first: boolean, age: number): void => {
    const { skill } = plan;
    const { delivery, vfx } = skill;
    const { x, z } = hero.pos;
    const target: number = delivery.type === 'area' && delivery.anchor === 'ground' ? SHOW.target : x;
    const height: number = vfx.cue === 'hand' ? SHOW.height : 0;
    const fiery: boolean = skill.element === 'fire';
    const radius: number = delivery.type === 'area' && delivery.anchor === 'ground' ? SHOW.target : SHOW.radius;
    const ring = (at: number, reach: number): void => strokes.ring(at, z, reach, color, SHOW.burst);
    const zap = (at: number): void => previewBolt(effects.add, new Vector3(at, SHOW.height * 2, z), new Vector3(at, 0, z), color, false);
    light.intensity = SHOW.glow * (first ? 1 : SHOW.repeatStrength) * vfx.light;
    if (first || plan.spins) spray(x, height, z, color, vfx.impact?.sparks ?? SHOW.sparkCount, SHOW.sparks);
    if (fiery) fire.spray(target, height, z, color, SHOW.flameCount, SHOW.embers);
    if (delivery.type === 'projectile') {
      previewVolley(effects.add, waves, skill, hero.pos, hero.facing, color);
    } else if (delivery.type === 'beam' || delivery.type === 'chain') {
      const from: Vector3 = new Vector3(x, SHOW.height, z);
      const to: Vector3 = new Vector3(SHOW.beam, SHOW.height, z);
      previewBolt(effects.add, from, to, color, false);
      previewBolt(effects.add, from, to, color, true);
      spray(to.x, to.y, to.z, color, SHOW.beamCount, SHOW.sparks);
    } else if (skill.trail?.from === 'aim') {
      const to: number = SHOW.target + Math.sin(age * SHOW.fenceSpeed) * SHOW.blink;
      zap(to);
      ring(to, SHOW.blink);
      previewBolt(effects.add, new Vector3(x, SHOW.height, z), new Vector3(to, 0, z), color, true);
    } else if (delivery.type === 'area') {
      if (first && delivery.anchor === 'caster') {
        aura = createAuraRibbons(color, Math.random, fiery);
        aura.moveTo(x, z);
        scene.add(aura.group);
      }
      if (vfx.style === 'storm') zap(target + Math.cos(SHOW.stormSpeed * age) * SHOW.blink);
      if (delivery.length > 0) {
        const at: number = Math.min(SHOW.beam, x + SHOW.laneStart + age * SHOW.spread);
        fire.spray(at, 0, z, color, SHOW.burstCount, SHOW.embers);
        ring(at, SHOW.blink);
      } else {
        ring(target, radius);
      }
    } else if (delivery.type === 'arc' || (delivery.type === 'nova' && vfx.style === 'slash')) {
      strokes.slash(x, z, directionOf(hero.facing), radius, delivery.type === 'arc' ? delivery.arcDegrees : SHOW.sweep, color, false, skill.damage.type === 'physical' && vfx.lightning === null);
      if (vfx.lightning !== null) zap(x + SHOW.blink);
    } else if (!plan.spins) {
      if (delivery.type === 'blink' || delivery.type === 'dash') {
        ring(-x, SHOW.blink);
        spray(-x, SHOW.height, z, color, SHOW.burstCount, SHOW.sparks);
      }
      if (vfx.lightning !== null) zap(x);
      if (vfx.water !== null) surfWave(effects.add, x, z, radius, new Color(vfx.water.foam), color, SHOW.burst);
      else ring(x, radius);
    }
    useStudioFloor(scene);
  };

  const clear = (): void => {
    effects.clear();
    waves.clear();
    fire.clear();
    aura?.dispose();
    aura = null;
    light.intensity = 0;
    bounce.intensity = 0;
    for (const body of company) body.view.dispose();
    company.length = 0;
  };
  return {
    clear,
    step(plan: Rehearsal, hero: PlayerState, previous: number, elapsed: number, dt: number): void {
      time += dt;
      const { skill, windup, release } = plan;
      const { x, z } = hero.pos;
      const age: number = elapsed - windup;
      color.set(skill.vfx.color);
      light.intensity *= Math.exp(-SHOW.fall * dt);
      light.position.set(x + Math.sin(hero.facing), SHOW.height, z + SHOW.front);
      bounce.position.set(x, -SHOW.below, z);
      if (skill.press?.type === 'charge' && crossed(previous, elapsed, 0)) {
        strokes.gather(x, z, color, windup);
        useStudioFloor(scene);
      }
      const first: boolean = crossed(previous, elapsed, windup);
      const echo: boolean = skill.echo > 0 && crossed(previous, elapsed, windup + skill.echo);
      const pulse: number = skill.delivery.type === 'area' ? REHEARSAL.area : release - windup;
      if (first || echo || repeats(skill, age, dt, pulse)) cast(plan, hero, first, age);
      if (skill.delivery.type === 'summon' && age >= 0) summon(skill, hero, dt, age);
      light.color.copy(color);
      bounce.color.copy(color);
      bounce.intensity = light.intensity * SHOW.bounce;
      aura?.setTarget(age < REHEARSAL.area ? 1 : 0);
      aura?.update(dt, time);
      effects.update(dt);
      waves.update(dt, (): Vec2 => hero.pos);
      fire.update(dt, time);
    },
    dispose(): void {
      clear();
      fire.mesh.geometry.dispose();
      fire.mesh.material.dispose();
      fire.mesh.removeFromParent();
      light.removeFromParent();
      bounce.removeFromParent();
    },
  };
}
