import { heightAt } from '../../sim/nav/terrain.ts';
import type { Scene } from 'three';
import { Color, Vector2 } from 'three';
import type { ObjectiveTarget, TargetSource } from '../../sim/world/objective.ts';
import { LIVE_TARGETS, momentEntryCue } from '../../sim/world/objective.ts';
import { routeCorner } from '../../sim/world/route-corner.ts';
import type { Vec2 } from '../../sim/math.ts';
import type { World } from '../../sim/world/types.ts';
import { el, setText } from '../hud/dom.ts';
import { watchSize } from '../render/element-size.ts';
import type { ElementSize } from '../render/element-size.ts';
import type { LightPool } from '../render/light-pool.ts';
import { createLightPool } from '../render/light-pool.ts';
import type { IsoCamera } from '../render/iso-camera.ts';
import { placeTag } from '../render/label-edge.ts';
import type { TagPlace } from '../render/label-edge.ts';
import { SPOKEN_LINES } from '../render/label-room.ts';
import { arrowToward, bearingOf, easeBearing, insideInset } from './arrow-geometry.ts';
import { glowsAt } from './objective-glow.ts';
import type { ArrowPlacement, ArrowView, Point, Rect } from './arrow-geometry.ts';
import { ARROW_NAME, arrowName, placeNamesItself } from './arrow-name.ts';
import type { ArrowNameView } from './arrow-name-view.ts';
import { createArrowNameView } from './arrow-name-view.ts';
import css from './objective.css?inline';
import type { LabelGlide } from '../render/label-glide.ts';
import { createGlide, glideToward } from '../render/label-glide.ts';

export const OBJECTIVE = {
  color: 0xe8b866,
  glowStrength: 0.12,
  pulseSpeed: 2.4,
  pulseDepth: 0.25,
  lift: 0.09,
  momentLift: 2.65,
  momentPointer: 8,
  ease: 6,
  screenMargin: 56,
  hudGap: 14,
  hudReadSeconds: 0.25,
  routeSeconds: 0.25,
  hudBlockers: ['.hud-bottom', '.hud-globe-group', '.minimap-corner', '.hud-quests', '.hud-top', '.hud-boss.visible', '.tc-btn:not(.empty)', '.tc-stick', '.tc-rotate', '.npc-label:not(.astray) > span'],
  hintBoxes: ['.hud-hint.visible', ...SPOKEN_LINES],
} as const;

function hudRects(root: ParentNode, selectors: readonly string[]): Rect[] {
  const rects: Rect[] = [];
  for (const selector of selectors) {
    for (const element of root.querySelectorAll(selector)) {
      const box: DOMRect = element.getBoundingClientRect();
      if (box.width > 0 && box.height > 0 && getComputedStyle(element).visibility !== 'hidden') rects.push({ left: box.left, top: box.top, right: box.right, bottom: box.bottom });
    }
  }
  return rects;
}

export interface ObjectiveMarker {
  readHud(dt: number): void;
  update(dt: number, time: number, world: World): void;
}

function sameSpot(a: ObjectiveTarget | null, b: ObjectiveTarget | null): boolean {
  return a !== null && b !== null && a.objective.id === b.objective.id && (a.kind === b.kind || (a.pos.x === b.pos.x && a.pos.z === b.pos.z));
}

export function createObjectiveMarker(scene: Scene, camera: IsoCamera, hud: HTMLElement, targets: TargetSource = LIVE_TARGETS, names: () => readonly Rect[] = (): readonly Rect[] => []): ObjectiveMarker {
  const style: HTMLStyleElement = el('style', '', hud);
  style.textContent = css;
  const size: ElementSize = watchSize(hud);
  const glow: LightPool = createLightPool(new Color(OBJECTIVE.color), false);
  for (const part of glow.group.children) part.renderOrder = 5;
  glow.group.visible = false;
  scene.add(glow.group);
  const arrow: HTMLDivElement = el('div', 'objective-arrow', hud);
  el('div', 'objective-arrow-head', arrow);
  const place: ArrowNameView = createArrowNameView(hud);
  const moment: HTMLDivElement = el('div', 'objective-moment', hud);
  moment.setAttribute('aria-hidden', 'true');
  const screen: Vector2 = new Vector2();
  const project = (x: number, y: number, z: number): Point | null => (camera.project(x, y, z, screen) ? { x: screen.x, y: screen.y } : null);
  let blockers: Rect[] = [];
  let hints: Rect[] = [];
  let sinceRead: number = Infinity;
  let read: boolean = false;
  let previous: ObjectiveTarget | null = null;
  let level: number = 0;
  let corner: Vec2 | null = null;
  let sinceRoute: number = Infinity;
  let bearing: number | null = null;
  let cueWidth: number = 0;
  let cueHeight: number = 0;
  let cued: boolean = false;
  const glide: LabelGlide = createGlide();
  const measureCue = (): void => {
    cueWidth = moment.offsetWidth;
    cueHeight = moment.offsetHeight + OBJECTIVE.momentPointer;
  };
  const readBoxes = (): void => {
    blockers = hudRects(document, OBJECTIVE.hudBlockers);
    hints = hudRects(hud, OBJECTIVE.hintBoxes);
    if (cued) measureCue();
    place.measure();
    sinceRead = 0;
    read = true;
  };

  return {
    readHud(dt: number): void {
      sinceRead += dt;
      if (previous !== null && sinceRead >= OBJECTIVE.hudReadSeconds) readBoxes();
    },
    update(dt: number, time: number, world: World): void {
      const target: ObjectiveTarget | null = world.player.alive ? targets.objective(world) : null;
      if (!sameSpot(previous, target)) {
        level = 0;
        corner = null;
        bearing = null;
      }
      previous = target;
      const goal: number = glowsAt(target) ? 1 : 0;
      level += (goal - level) * (1 - Math.exp(-OBJECTIVE.ease * dt));
      const targetFloor: number = target === null ? 0 : heightAt(world.zone, target.pos.x, target.pos.z);
      if (target !== null) glow.place(target.pos.x, targetFloor + OBJECTIVE.lift, target.pos.z, target.radius);
      glow.group.visible = level > 0.01;
      glow.set(level * OBJECTIVE.glowStrength * (1 + Math.sin(time * OBJECTIVE.pulseSpeed) * OBJECTIVE.pulseDepth), time);
      let placement: ArrowPlacement | null = null;
      let cuePoint: Point | null = null;
      const cue: string | null = momentEntryCue(target);
      sinceRoute += dt;
      if (target !== null && world.dialogue === null) {
        if (corner === null || sinceRoute >= OBJECTIVE.routeSeconds) {
          corner = routeCorner(world, target.pos);
          sinceRoute = 0;
        }
        bearing = easeBearing(bearing, bearingOf(world.player.pos, corner), dt);
        if (!read) readBoxes();
        const view: ArrowView = { width: size.width, height: size.height, margin: OBJECTIVE.screenMargin, gap: OBJECTIVE.hudGap, blockers, hints };
        placement = arrowToward(project, world.player.pos, target.pos, bearing, heightAt(world.zone, world.player.pos.x, world.player.pos.z), view);
        if (cue !== null) {
          const ground: Point | null = project(target.pos.x, targetFloor, target.pos.z);
          const at: Point | null = project(target.pos.x, targetFloor + OBJECTIVE.momentLift, target.pos.z);
          if (ground !== null && at !== null && insideInset(ground, view)) cuePoint = at;
        }
      }
      if (cuePoint !== null && cue !== null) {
        if (!cued || moment.textContent !== cue) {
          setText(moment, cue, false);
          measureCue();
          cued = true;
          moment.classList.add('visible');
        }
        const label: TagPlace = placeTag(cuePoint.x, cuePoint.y + OBJECTIVE.momentPointer, cueWidth, cueHeight, size, blockers);
        moment.style.transform = `translate(${label.x.toFixed(2)}px, ${(label.y - OBJECTIVE.momentPointer).toFixed(2)}px) translate(-50%, -100%)`;
      } else if (cued) {
        cued = false;
        moment.classList.remove('visible');
      }
      arrow.classList.toggle('visible', placement !== null);
      if (placement === null) glide.started = false;
      else {
        glideToward(glide, placement.x, placement.y, dt);
        arrow.style.transform = `translate(${glide.x.toFixed(2)}px, ${glide.y.toFixed(2)}px) rotate(${placement.angle.toFixed(3)}rad)`;
      }
      const name: string | null = arrowName(target);
      if (target === null || placement === null || name === null || placeNamesItself(project(target.pos.x, targetFloor + ARROW_NAME.ownLift, target.pos.z), size)) place.hide();
      else place.show(dt, name, { x: glide.x, y: glide.y, angle: placement.angle }, { view: size, blockers: [...blockers, ...hints], names: names() });
    },
  };
}
