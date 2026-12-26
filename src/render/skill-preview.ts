import type { OrthographicCamera, Scene } from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { plainHero } from '../../sim/appearance.ts';
import type { Content, SkillDef, SkillTreeNodeDef, SkillVariant, WeaponGroup } from '../../sim/content/types.ts';
import { HERO, heroRig } from '../../sim/hero.ts';
import { heldGear, heroBase, lookOf, type Look } from '../../sim/wear.ts';
import { heldGroup } from '../../sim/weapons.ts';
import type { PlayerState, World } from '../../sim/world/types.ts';
import { warnInConsole } from '../backend/console-log.ts';
import type { SkillPreview } from '../hud/tree-preview.ts';
import { ACTOR, createActorView, type ActorPose } from './actor-view.ts';
import { createBladeSwings } from './blade-swings.ts';
import { loadNeeds, type CharacterLibrary, type Dresser, type LoadedRig, type RigInstance } from './character-loader.ts';
import { createHeroDresser } from './dressed-hero.ts';
import { useStudioFloor } from './ground-decal.ts';
import { withHeroCombat, type HeroCombatView } from './hero-combat.ts';
import { figureNeeds } from './item-pictures-start.ts';
import type { StudioFigure, StudioPreview, ThumbnailStudio } from './item-thumbnails.ts';
import { createParticles, type OwnedParticles } from './particles.ts';
import { previewAction, rehearse, rehearsalHero, REHEARSAL, type Rehearsal, stillTime } from './skill-rehearsal.ts';
import { createSkillEffects, type SkillEffects } from './skill-effects.ts';
import { withFlatFloor } from './terrain-lift.ts';

const FRAME = {
  width: 480,
  height: 270,
  span: 2.94,
  lift: 7.8,
  distance: 17,
  aim: 0.86,
  attack: 0.5,
} as const;

function compose(camera: OrthographicCamera): void {
  const half: number = FRAME.span / 2;
  camera.top = half;
  camera.bottom = -half;
  camera.right = half * FRAME.width / FRAME.height;
  camera.left = -camera.right;
  camera.position.set(0, FRAME.lift, FRAME.distance);
  camera.lookAt(0, FRAME.aim, 0);
  camera.updateProjectionMatrix();
}

export function previewGear(content: Content, player: PlayerState, skill: SkillDef): readonly string[] {
  const held: string | null = heldGroup(content, player.equipped);
  const current: readonly string[] = heldGear(content, player.equipped);
  const change = (entry: SkillVariant): boolean => entry.becomes === skill.id;
  const node = content.skillTree.find((entry: SkillTreeNodeDef): boolean => entry.variants.some(change) || entry.unlock === skill.id);
  const parent: string | undefined = node?.variants.find(change)?.skill;
  const groups: readonly WeaponGroup[] = content.chart.weaponGroups;
  const required: WeaponGroup | undefined = groups.find((group: WeaponGroup): boolean => content.itemBases.get(group.starter)?.variants.some((entry: SkillVariant): boolean => entry.becomes === parent) === true);
  const swapped: boolean = groups.some((group: WeaponGroup): boolean => group.id === held && (content.itemBases.get(group.starter)?.variants.length ?? 0) > 0);
  const blade: boolean = skill.vfx.cue === 'blade' && (held === null || swapped);
  const family: WeaponGroup | undefined = required
    ?? groups.find((group: WeaponGroup): boolean => group.id === node?.weapon && (held === null || blade))
    ?? (blade ? groups.find((group: WeaponGroup): boolean => content.itemBases.get(group.starter)?.variants.length === 0) : undefined);
  if (family === undefined || family.id === held) return current;
  return heldGear(content, { ...player.equipped, weapon: { base: family.starter } });
}

function stageSkill(world: World, player: PlayerState, library: CharacterLibrary, loaded: LoadedRig, scene: Scene, camera: OrthographicCamera, selected: () => SkillDef): StudioFigure {
  compose(camera);
  const hero: PlayerState = rehearsalHero(player);
  const rig: RigInstance = createHeroDresser(world.content, library, false)(loaded, hero, hero.equipped, 'together');
  const particles: OwnedParticles = createParticles(scene, (): number => 0);
  const actor: HeroCombatView = withHeroCombat(createActorView(rig, HERO.size, FRAME.attack, undefined, undefined, plainHero(hero.hero)), scene, particles, createBladeSwings(scene));
  scene.add(rig.root);
  const effects: SkillEffects = createSkillEffects(scene, particles, library, world);
  useStudioFloor(scene);
  let prepared: Rehearsal | null = null;
  let time: number = 0;
  let elapsed: number = -REHEARSAL.start;
  let side: number = 1;
  const reset = (skill: SkillDef): Rehearsal => {
    side = 1;
    elapsed = -REHEARSAL.start;
    hero.action = null;
    hero.skills = [skill];
    actor.combat(0, time, hero);
    actor.clearCombat();
    actor.standDown();
    effects.clear();
    particles.clear();
    const gear: readonly string[] = previewGear(world.content, hero, skill);
    rig.setGear(gear.every((id: string): boolean => library.attachments.has(id)) ? gear : heldGear(world.content, hero.equipped));
    const plan: Rehearsal = rehearse(skill);
    actor.face(plan.angle);
    return plan;
  };
  const advance = (skill: SkillDef, plan: Rehearsal, dt: number): void => {
    time += dt;
    const previous: number = elapsed;
    elapsed += dt;
    if (elapsed >= plan.cycle) {
      elapsed -= plan.cycle + REHEARSAL.start;
      if (plan.moves) side = -side;
      effects.clear();
    }
    hero.action = previewAction(plan, hero, elapsed, side, dt);
    if (previous < 0 && elapsed >= 0 && skill.press?.type !== 'travel') actor.startAction(skill.animation, plan.windup, skill.recovery, skill.press?.type === 'charge');
    actor.combat(dt, time, hero);
    const pose: ActorPose = {
      pos: hero.pos, facing: hero.facing, motion: hero.motion, gait: 0, busy: hero.action !== null, held: false, knockTime: 0, deadTime: 0, beat: null,
      ...(hero.action !== null && skill.press?.type === 'travel' ? { flightTime: elapsed } : {}),
    };
    actor.sync(dt, pose, { rise: 1, floor: 0, turnRate: ACTOR.turnRate, seen: true });
    effects.step(plan, hero, previous, elapsed, dt);
    particles.update(dt);
  };
  return {
    step: (seconds: number): void => withFlatFloor((): void => {
      const skill: SkillDef = selected();
      if (prepared?.skill !== skill) prepared = reset(skill);
      const plan: Rehearsal = prepared;
      if (seconds > 0) {
        advance(skill, plan, Math.min(REHEARSAL.step, seconds * REHEARSAL.pace));
        return;
      }
      const remaining: number = stillTime(plan) - elapsed;
      const steps: number = Math.ceil(remaining / REHEARSAL.step);
      for (let index: number = 0; index < steps; index += 1) advance(skill, plan, remaining / steps);
    }),
    dispose(): void {
      effects.dispose();
      actor.dispose();
      particles.dispose();
    },
  };
}

export function createSkillPreview(world: World, library: CharacterLibrary, loader: GLTFLoader, dresser: Dresser, preview: ThumbnailStudio['preview']): SkillPreview {
  let active: StudioPreview | null = null;
  let request: Promise<StudioPreview | null> | null = null;
  let selected: SkillDef | null = null;
  let failed: boolean = false;
  const close = (): void => {
    active?.dispose();
    request = null;
    active = null;
    selected = null;
    failed = false;
  };
  const fail = (error: unknown): void => {
    close();
    failed = true;
    warnInConsole(`A skill preview failed: ${String(error)}`);
  };
  const mount = async (first: SkillDef): Promise<StudioPreview | null> => {
    const player: PlayerState = world.player;
    const rig: string = heroRig(world.content, player.hero);
    const look: Look = lookOf(world.content, rig, heroBase(world.content, rig, player.appearance), player.equipped);
    const needs = figureNeeds(world.content, { rig, look, key: rig });
    const summoned: Look = lookOf(world.content, rig, heroBase(world.content, rig), null);
    const wearables: Set<string> = new Set<string>([...needs.wearables, ...figureNeeds(world.content, { rig, look: summoned, key: rig }).wearables]);
    const attachments: Set<string> = new Set<string>(needs.attachments);
    for (const family of world.content.chart.weaponGroups) {
      const id: string | null | undefined = world.content.itemBases.get(family.starter)?.visual;
      if (id !== null && id !== undefined) attachments.add(id);
    }
    await loadNeeds(loader, world.content, dresser, library, { ...needs, wearables, attachments });
    const loaded: LoadedRig | undefined = library.rigs.get(rig);
    if (loaded === undefined || selected === null) return null;
    return preview((scene: Scene, camera: OrthographicCamera): StudioFigure => stageSkill(world, player, library, loaded, scene, camera, (): SkillDef => selected ?? first));
  };
  const open = async (pending: Promise<StudioPreview | null>): Promise<void> => {
    try {
      const made: StudioPreview | null = await pending;
      if (request !== pending) made?.dispose();
      else active = made;
    } catch (error) {
      if (request === pending) fail(error);
    }
  };
  return {
    close,
    draw(dt: number, skill: SkillDef, canvas: HTMLCanvasElement): boolean {
      if (failed) return false;
      selected = skill;
      if (request === null) {
        request = mount(skill);
        void open(request);
      }
      try {
        return active?.draw(dt, canvas, FRAME.width, FRAME.height) ?? false;
      } catch (error) {
        fail(error);
        return false;
      }
    },
  };
}
