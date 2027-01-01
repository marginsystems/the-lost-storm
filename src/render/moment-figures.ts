import type { AnimationAction, AnimationClip, Object3D } from 'three';
import { Color, LoopRepeat } from 'three';
import type { MomentEcho } from '../../sim/content/moment-types.ts';
import type { Content, MonsterDef } from '../../sim/content/types.ts';
import { hiddenBodyParts, wornWearables } from '../../sim/wear.ts';
import type { TransitWalker } from '../../sim/world/moment-transit.ts';
import { TRANSIT_RULES, walksAcross } from '../../sim/world/moment-transit.ts';
import type { MomentFigure } from '../../sim/world/types.ts';
import { renderBudget } from '../mobile/quality.ts';
import { wornOn } from './character-library.ts';
import type { CharacterLibrary, LoadedRig, RigInstance } from './character-loader.ts';
import { hasWear, instantiateRig } from './character-loader.ts';
import type { GhostUniforms } from './ghost-material.ts';
import { createGhostUniforms, rimPhases } from './ghost-material.ts';
import { cullPosedSkin } from './skin-sight.ts';

export const MOMENT_FIGURES = {
  echoMix: 0.12,
  walkBlend: 0.25,
} as const;

export const STILL: Color = new Color(0xdde1e8);

export interface FigureView {
  readonly rig: RigInstance;
  readonly action: AnimationAction;
  readonly echo: number;
  readonly ghost: GhostUniforms;
  walk: AnimationAction | null;
  shown: number;
}

export interface MomentFigures {
  ready(echo: MomentEcho): LoadedRig | null;
  readyCount(): number;
  make(seed: number, parent: Object3D, figure: MomentFigure, echo: MomentEcho): FigureView | null;
}

export interface MomentFiguresDeps {
  readonly content: Content;
  readonly library: CharacterLibrary;
  readonly feather: boolean;
}

function clipOf(rig: RigInstance, name: string): AnimationClip {
  switch (name) {
    case 'idle':
      return rig.clips.idle;
    case 'run':
      return rig.clips.run;
    case 'hit':
      return rig.clips.hit[0] ?? rig.clips.idle;
    case 'death':
      return rig.clips.death[0] ?? rig.clips.idle;
    default:
      return rig.clips.actions.get(name)?.clip ?? rig.clips.idle;
  }
}

export function strideFigure(view: FigureView, walker: TransitWalker, dt: number): void {
  if (view.walk === null) {
    const gait: AnimationClip = view.rig.clips.gaits[walker.gait]?.clip ?? view.action.getClip();
    const walk: AnimationAction = gait === view.action.getClip() ? view.action : view.rig.mixer.clipAction(gait);
    if (walk !== view.action) {
      walk.setLoop(LoopRepeat, Infinity);
      walk.play();
      view.action.crossFadeTo(walk, MOMENT_FIGURES.walkBlend, false);
    }
    view.walk = walk;
  }
  view.action.timeScale = walker.crossing.rate;
  view.walk.timeScale = walker.crossing.rate;
  view.rig.mixer.update(dt);
}

export function createMomentFigures(deps: MomentFiguresDeps): MomentFigures {
  const { content, library } = deps;

  const ready = (echo: MomentEcho): LoadedRig | null => {
    const monster: MonsterDef | undefined = content.monsters.get(echo.monster);
    if (monster === undefined) return null;
    const rigId: string = echo.look?.rig ?? monster.rig;
    const loaded: LoadedRig | undefined = library.rigs.get(rigId);
    if (loaded === undefined || !hasWear(library, loaded.def.frame, wornOn(loaded, wornWearables(content, rigId, echo.look?.wear ?? monster.wear, null)), echo.look?.gear ?? monster.gear)) return null;
    return loaded;
  };

  return {
    ready,
    readyCount(): number {
      let count: number = 0;
      for (const def of content.moments.defs.values()) {
        for (const echo of def.echoes) if (ready(echo) !== null) count += 1;
      }
      return count;
    },
    make(seed: number, parent: Object3D, figure: MomentFigure, echo: MomentEcho): FigureView | null {
      const monster: MonsterDef | undefined = content.monsters.get(echo.monster);
      const loaded: LoadedRig | null = ready(echo);
      if (monster === undefined || loaded === null) return null;
      const rigId: string = echo.look?.rig ?? monster.rig;
      const wear: readonly string[] = wornOn(loaded, echo.look?.wear ?? monster.wear);
      const gear: readonly string[] = echo.look?.gear ?? monster.gear;
      const ghost: GhostUniforms = createGhostUniforms(STILL, MOMENT_FIGURES.echoMix);
      ghost.phases.value.copy(rimPhases(seed));
      const rig: RigInstance = instantiateRig(loaded, library, { tint: '#ffffff', glow: '#ffffff', ghost, feather: deps.feather, bystander: true });
      rig.setGear(gear);
      const worn: string[] = wornWearables(content, rigId, wear, null);
      rig.setWear(worn, hiddenBodyParts(content, worn));
      if (renderBudget().name === 'mobile') rig.root.traverse(cullPosedSkin);
      if (walksAcross(TRANSIT_RULES, echo)) {
        rig.root.traverse((object: Object3D): void => {
          object.castShadow = false;
        });
      }
      rig.root.position.set(figure.pos.x - parent.position.x, 0, figure.pos.z - parent.position.z);
      rig.root.rotation.y = figure.facing;
      rig.root.scale.setScalar(echo.look?.scale ?? monster.scale);
      const clip: AnimationClip = clipOf(rig, echo.pose.clip);
      const action: AnimationAction = rig.mixer.clipAction(clip);
      action.setLoop(LoopRepeat, Infinity);
      action.play();
      action.time = echo.pose.at * clip.duration;
      action.timeScale = 0;
      rig.mixer.update(0);
      rig.setOpacity(0);
      parent.add(rig.root);
      return { rig, action, echo: figure.echo, ghost, walk: null, shown: 0 };
    },
  };
}
