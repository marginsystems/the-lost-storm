import { Color, type OrthographicCamera, type Scene } from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Content, SkillDef, SkillTreeNodeDef, SkillVariant, WeaponGroup } from '../../sim/content/types.ts';
import { HERO, heroRig } from '../../sim/hero.ts';
import { heldGear, heroBase, lookOf, type Look } from '../../sim/wear.ts';
import { heldGroup } from '../../sim/weapons.ts';
import { pushDistance } from '../../sim/world/movement.ts';
import type { PlayerState, World } from '../../sim/world/types.ts';
import { warnInConsole } from '../backend/console-log.ts';
import type { PreviewOptions, SkillPreview } from '../hud/tree-preview.ts';
import { ACTOR, createActorView, poseOf } from './actor-view.ts';
import { createBladeSwings } from './blade-swings.ts';
import { loadNeeds, type CharacterLibrary, type Dresser, type LoadedRig, type RigInstance } from './character-loader.ts';
import { createHeroDresser } from './dressed-hero.ts';
import { useStudioFloor } from './ground-decal.ts';
import { createGroundLight, type GroundLight } from './ground-light.ts';
import { withHeroCombat, type HeroCombatView } from './hero-combat.ts';
import { figureNeeds } from './item-pictures-start.ts';
import type { StudioFigure, StudioPreview, ThumbnailStudio } from './item-thumbnails.ts';
import { createParticles, type OwnedParticles } from './particles.ts';
import { RAIN_MIRROR } from './rain-mirror.ts';
import { createSkillEncounter, previewMonster, type SkillEncounter } from '../../sim/world/skill-encounter.ts';
import { REHEARSAL, stillTime } from './skill-rehearsal.ts';
import { createSkillTargets, type SkillTargets } from './skill-targets.ts';
import { createSkillEffects, type SkillEffects } from './skill-effects.ts';
import { withFlatFloor } from './terrain-lift.ts';

const FRAME = {
  width: 480,
  height: 270,
  maxWidth: 1440,
  step: 16,
  single: 6,
  group: 7.4,
  shoulder: 1.17,
  sole: 0.45,
  crown: 0.23,
  readout: 0.148,
  body: 2.25,
  throw: 1.25,
  follow: 1.18,
  lift: 8.6,
  depth: 9.7,
  distance: 17,
  attack: 0.5,
  floor: { fill: 0.74, band: 0, width: 0.44, wobble: 0.065, grain: 0.29, seed: 1 },
  shade: [0.15, 0.2, 0.26],
  surface: 0.7,
} as const;

const DEFAULT: PreviewOptions = { targets: 'single', speed: 'slow' };

export function frameSkill(camera: OrthographicCamera, encounter: SkillEncounter): void {
  camera.layers.enable(RAIN_MIRROR.unreflectedLayer);
  const { world, plan } = encounter;
  const mid: number = REHEARSAL.mid;
  const group: boolean = world.monsters.length > 1;
  const lift: number = group ? FRAME.depth : FRAME.lift;
  const angle: number = Math.atan2(lift, FRAME.distance);
  const sine: number = Math.sin(angle);
  const cosine: number = Math.cos(angle);
  const aspect: number = FRAME.width / FRAME.height;
  const { origin, aim } = plan;
  const moving: boolean = plan.traverses || plan.skill.leap !== null;
  let left: number = Math.min(origin.x, moving ? origin.x + aim.x : origin.x);
  let right: number = Math.max(origin.x, moving ? origin.x + aim.x : origin.x);
  let high: number = FRAME.body * cosine - (origin.z - mid) * sine;
  let low: number = -(origin.z - mid) * sine;
  for (const monster of world.monsters) {
    const rig = world.content.rigs.get(monster.def.rig);
    const height: number = rig === undefined ? FRAME.body : (rig.height * rig.scale + rig.lift) * monster.def.scale;
    const speed: number = Math.max(0, plan.skill.knockback) * monster.def.poise.knockback;
    const shove: number = Math.min(FRAME.throw, pushDistance({ x: speed, z: 0 }) * FRAME.follow);
    const dx: number = monster.pos.x - origin.x;
    const dz: number = monster.pos.z - origin.z;
    const along: number = shove / Math.max(1, Math.hypot(dx, dz));
    left = Math.min(left, monster.pos.x + Math.min(0, dx * along));
    right = Math.max(right, monster.pos.x + Math.max(0, dx * along));
    high = Math.max(high, height * cosine - (monster.pos.z + Math.min(0, dz * along) - mid) * sine);
    low = Math.min(low, -(monster.pos.z + Math.max(0, dz * along) - mid) * sine);
  }
  const height: number = (high - low + FRAME.sole + FRAME.crown) / (1 - FRAME.readout);
  const span: number = Math.max(group ? FRAME.group : FRAME.single, right - left + FRAME.shoulder * 2, height * aspect);
  const x: number = (left + right) / 2;
  const y: number = (high + FRAME.crown + low - FRAME.sole + span / aspect * FRAME.readout) / (2 * cosine);
  camera.right = span / 2;
  camera.left = -camera.right;
  camera.top = camera.right / aspect;
  camera.bottom = -camera.top;
  camera.position.set(x, lift + y, mid + FRAME.distance);
  camera.lookAt(x, y, mid);
  camera.updateProjectionMatrix();
}

function sameBuild(a: PreviewOptions, b: PreviewOptions): boolean {
  if (a.targets !== b.targets || a.replay !== b.replay || a.cycle !== b.cycle || a.stats !== b.stats) return false;
  if (a.allocated === b.allocated) return true;
  return a.allocated !== undefined && b.allocated?.length === a.allocated.length && a.allocated.every((node: string, index: number): boolean => node === b.allocated?.[index]);
}

export function previewGear(content: Content, player: PlayerState, skill: SkillDef): readonly string[] {
  const held: string | null = heldGroup(content, player.equipped);
  const current: readonly string[] = heldGear(content, player.equipped);
  const change = (entry: SkillVariant): boolean => entry.becomes === skill.form;
  const node = content.skillTree.find((entry: SkillTreeNodeDef): boolean => entry.variants.some(change) || entry.unlock === skill.form);
  const parent: string | undefined = node?.variants.find(change)?.skill ?? skill.form;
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

interface SkillFigure extends StudioFigure {
  paint(canvas: HTMLCanvasElement): void;
}

function stageSkill(world: World, player: PlayerState, library: CharacterLibrary, loaded: LoadedRig, scene: Scene, camera: OrthographicCamera, selected: () => SkillDef, settings: () => PreviewOptions): SkillFigure {
  const rig: RigInstance = createHeroDresser(world.content, library, false)(loaded, player, player.equipped, 'together');
  const particles: OwnedParticles = createParticles(scene, (): number => 0);
  const actor: HeroCombatView = withHeroCombat(createActorView(rig, HERO.size, FRAME.attack, undefined, undefined, true), scene, particles, createBladeSwings(scene));
  const floor: GroundLight = createGroundLight(new Color(...FRAME.shade), { kind: 'round', radius: 1, inner: 0, arc: Math.PI * 2 }, FRAME.floor, 'shade');
  const base: number = floor.mesh.scale.x;
  floor.mesh.renderOrder = 0;
  floor.pose(1, 0);
  scene.add(rig.root, floor.mesh);
  const effects: SkillEffects = createSkillEffects(scene, particles, library, world.content);
  const targets: SkillTargets = createSkillTargets(world.content, library, scene, camera);
  let shown: PreviewOptions = settings();

  const reset = (skill: SkillDef, previous?: SkillEncounter): SkillEncounter => {
    shown = settings();
    const next: SkillEncounter = createSkillEncounter(world.content, player, skill, shown, previous?.world.player.pos);
    const hero: PlayerState = next.world.player;
    actor.combat(0, 0, hero);
    actor.clearCombat();
    actor.standDown();
    effects.clear();
    particles.clear();
    const gear: readonly string[] = previewGear(world.content, hero, skill);
    rig.setGear(gear.every((id: string): boolean => library.attachments.has(id)) ? gear : heldGear(world.content, hero.equipped));
    if (previous === undefined) actor.face(next.plan.angle);
    targets.prepare(next.world);
    frameSkill(camera, next);
    floor.mesh.position.set(camera.position.x, 0, REHEARSAL.mid);
    floor.mesh.scale.setScalar(base * camera.right * FRAME.surface);
    useStudioFloor(scene);
    return next;
  };

  let encounter: SkillEncounter = reset(selected());
  const advance = (dt: number): void => {
    encounter.step(dt);
    const { world: stage, plan } = encounter;
    const hero: PlayerState = stage.player;
    for (const event of stage.events) {
      if (event.type !== 'skill_start' || event.actorId !== hero.id || event.skill.press?.type === 'travel') continue;
      const charge: boolean = event.skill.press?.type === 'charge';
      actor.startAction(event.skill.animation, charge ? plan.windup : event.windup, event.recovery, charge);
    }
    targets.step(stage, dt);
    actor.combat(dt, stage.time, hero);
    actor.sync(dt * targets.rate(hero.id), poseOf(hero, null), { rise: 1, floor: 0, turnRate: ACTOR.turnRate, seen: true, runningLean: hero.action === null });
    effects.step(encounter, dt);
    particles.update(dt);
  };

  return {
    paint: (canvas: HTMLCanvasElement): void => targets.paint(canvas),
    step: (seconds: number): void => withFlatFloor((): void => {
      const skill: SkillDef = selected();
      const options: PreviewOptions = settings();
      if (encounter.plan.skill !== skill || !sameBuild(shown, options)) encounter = reset(skill);
      else if (encounter.elapsed >= (options.cycle ?? encounter.plan.cycle)) encounter = reset(skill, encounter);
      const pace: number = options.speed === 'normal' ? 1 : REHEARSAL.pace;
      const duration: number = seconds > 0 ? Math.min(REHEARSAL.longestFrame, seconds * pace) : stillTime(encounter.plan) - encounter.elapsed;
      const steps: number = Math.ceil(duration / REHEARSAL.step);
      for (let index: number = 0; index < steps; index += 1) advance(duration / steps);
    }),
    dispose(): void {
      floor.dispose();
      targets.dispose();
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
  let options: PreviewOptions = DEFAULT;
  let failed: boolean = false;
  const close = (): void => {
    active?.dispose();
    request = null;
    active = null;
    selected = null;
    options = DEFAULT;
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
    const enemy = previewMonster(world.content);
    const enemyLook: Look = lookOf(world.content, enemy.rig, enemy.wear, null);
    for (const id of figureNeeds(world.content, { rig: enemy.rig, look: enemyLook, key: enemy.rig }).wearables) wearables.add(id);
    const rigs: Set<string> = new Set<string>([rig, enemy.rig]);
    const attachments: Set<string> = new Set<string>([...needs.attachments, ...enemy.gear]);
    for (const family of world.content.chart.weaponGroups) {
      const id: string | null | undefined = world.content.itemBases.get(family.starter)?.visual;
      if (id !== null && id !== undefined) attachments.add(id);
    }
    await loadNeeds(loader, world.content, dresser, library, { rigs, wearables, attachments });
    const loaded: LoadedRig | undefined = library.rigs.get(rig);
    if (loaded === undefined || !library.rigs.has(enemy.rig) || selected === null) return null;
    let mounted: SkillFigure | null = null;
    const stage: StudioPreview = await preview((scene: Scene, camera: OrthographicCamera): StudioFigure => {
      const figure: SkillFigure = stageSkill(world, player, library, loaded, scene, camera, (): SkillDef => selected ?? first, (): PreviewOptions => options);
      mounted = figure;
      return figure;
    });
    return {
      draw(dt: number, canvas: HTMLCanvasElement, width: number, height: number): boolean {
        if (!stage.draw(dt, canvas, width, height)) return false;
        mounted?.paint(canvas);
        return true;
      },
      dispose: (): void => stage.dispose(),
    };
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
    draw(dt: number, skill: SkillDef, canvas: HTMLCanvasElement, settings: PreviewOptions = DEFAULT): boolean {
      if (failed) return false;
      selected = skill;
      options = settings;
      if (request === null) {
        request = mount(skill);
        void open(request);
      }
      try {
        const pixels: number = canvas.clientWidth * window.devicePixelRatio;
        const width: number = Math.max(FRAME.width, Math.min(FRAME.maxWidth, Math.ceil(pixels / FRAME.step) * FRAME.step));
        return active?.draw(dt, canvas, width, width * FRAME.height / FRAME.width) ?? false;
      } catch (error) {
        fail(error);
        return false;
      }
    },
  };
}
