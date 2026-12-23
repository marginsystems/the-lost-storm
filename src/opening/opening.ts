import type { BookDef, PageDef, VoidShore } from '../../sim/content/story-types.ts';
import type { ZoneAmbience } from '../../sim/content/types.ts';
import { metresInland } from '../../sim/world/shore.ts';
import { blendAmbience, shoreLight } from '../render/shore-look.ts';
import { bookOf } from '../../sim/content/story.ts';
import { baseOf } from '../../sim/items.ts';
import type { Vec2 } from '../../sim/math.ts';
import { allHold } from '../../sim/world/conditions.ts';
import { hudHidden } from '../../sim/world/hud.ts';
import { readablePages } from '../../sim/world/story.ts';
import type { Command, ItemInstance, WakeState, World } from '../../sim/world/types.ts';
import type { HudGate } from '../hud/hud-gate.ts';
import { createHudGate, followWorld, hudGateCss } from '../hud/hud-gate.ts';
import type { IsoCamera } from '../render/iso-camera.ts';
import openingCss from './opening.css?inline';
import type { WakeFrame } from './wake-shot.ts';
import { wakeFrame } from './wake-shot.ts';
import type { WakeStyle } from './wake-style.ts';
import { createWakeStyle, WAKE_CLEAR, WAKE_STYLE } from './wake-style.ts';
import type { SpokenName } from '../backend/name-voice.ts';
import type { NameEcho } from './name-echo.ts';
import { createNameEcho } from './name-echo.ts';
import type { Reader } from './reader.ts';
import { createReader } from './reader.ts';
import type { OverlayManager } from '../hud/overlays.ts';
import type { PageVoice, PageVoiceDeps } from './page-voice.ts';
import { createPageVoice, pageLine } from './page-voice.ts';
import { firstWake, stormOver, WAKE_AMBIENCE, wakeAirAfter } from './wake-reveal.ts';

const LIDS = { className: 'wake-lids', hostId: WAKE_STYLE.veilId } as const;

function mountLids(): HTMLElement | null {
  const host: HTMLElement | null = document.getElementById(LIDS.hostId);
  if (host === null) return null;
  const made: HTMLElement = document.createElement('div');
  made.className = LIDS.className;
  made.hidden = true;
  host.append(made);
  return made;
}

function showLids(lids: Pick<HTMLElement, 'hidden'>, shown: boolean): void {
  if (lids.hidden === shown) lids.hidden = !shown;
}

export const OPENING = {
  ambienceStep: 0.004,
} as const;

export interface OpeningDeps {
  readonly world: World;
  readonly camera: IsoCamera;
  readonly hud: HTMLElement;
  readonly touch: boolean;
  readonly overlays: OverlayManager;
  readonly pageVoice: PageVoiceDeps;
  send(command: Command): void;
  nameOf(): string | null;
  fetchVoice(): Promise<SpokenName | null>;
  refreshName(): Promise<void>;
  playVoice(audio: ArrayBuffer): Promise<void>;
  setAmbience(ambience: ZoneAmbience): void;
  setRain(rain: number): void;
}

export interface Opening {
  readonly storm: number;
  readonly wakeAir: number;
  update(veiled?: boolean): void;
  readBook(item: ItemInstance): boolean;
  rereadCharacter(): void;
  arrived(): void;
}

function bookIn(world: World, item: ItemInstance): BookDef | null {
  return bookOf(world.content, baseOf(world.content, item));
}

function carriedBooks(world: World): Set<number> {
  const uids: Set<number> = new Set<number>();
  for (const item of world.player.inventory) if (item !== null && bookIn(world, item) !== null) uids.add(item.uid);
  return uids;
}

export function createOpening(deps: OpeningDeps): Opening {
  const { world, camera, hud } = deps;
  const style: HTMLStyleElement = document.createElement('style');
  style.textContent = openingCss;
  hud.append(style);
  let shift: Vec2 = { x: world.shift.x, z: world.shift.z };
  let shiftZone: string = world.zone.id;
  let framed: boolean = false;
  let lids: HTMLElement | null = null;
  const wakeStyle: WakeStyle = createWakeStyle(document.getElementById(WAKE_STYLE.veilId), document.getElementById(WAKE_STYLE.sceneId));
  let held: WakeState | null = null;
  const motion: MediaQueryList = window.matchMedia('(prefers-reduced-motion: reduce)');
  const reader: Reader = createReader(hud, deps.touch, deps.overlays);
  const pageVoice: PageVoice = createPageVoice(deps.pageVoice);
  const echo: NameEcho = createNameEcho({ root: hud, fetchVoice: (): Promise<SpokenName | null> => deps.fetchVoice(), play: (audio: ArrayBuffer): Promise<void> => deps.playVoice(audio), nameOf: (): string | null => deps.nameOf(), refreshName: (): Promise<void> => deps.refreshName() });
  let books: Set<number> = carriedBooks(world);
  let shownShore: number = 0;
  let lastFirstWake: number | null = null;
  let storm: number = 0;
  let wakeAir: number = 0;
  let shownStorm: number = 0;
  const gateStyle: HTMLStyleElement = document.createElement('style');
  gateStyle.textContent = hudGateCss();
  hud.append(gateStyle);
  const gate: HudGate = createHudGate(document.body, hudHidden(world));
  document.body.addEventListener('animationend', (event: AnimationEvent): void => {
    gate.settle(event.animationName);
  });

  const readBook = (item: ItemInstance): boolean => {
    const book: BookDef | null = bookIn(world, item);
    if (book === null) return true;
    const pages: PageDef[] = readablePages(world, book);
    const name: string | null = echo.spokenName() ?? deps.nameOf();
    return reader.open(
      book,
      pages.map((page: PageDef) => ({ page, name })),
      (): void => pageVoice.opened(pageLine(world.content.lines, pages)),
      (): void => {
        pageVoice.closed();
        for (const page of pages) deps.send({ type: 'read', book: book.id, page: page.id });
      },
      (): void => {
        books.delete(item.uid);
      },
    );
  };

  const noticeBooks = (): void => {
    const now: Set<number> = carriedBooks(world);
    for (const item of world.player.inventory) if (item !== null && now.has(item.uid) && !books.has(item.uid) && !readBook(item)) now.delete(item.uid);
    books = now;
  };

  return {
    get storm(): number { return storm; },
    get wakeAir(): number { return wakeAir; },
    readBook,
    rereadCharacter(): void {
      books = carriedBooks(world);
      shift = { x: world.shift.x, z: world.shift.z };
      shiftZone = world.zone.id;
      shownShore = 0;
      lastFirstWake = null;
      storm = 0;
      wakeAir = 0;
      shownStorm = 0;
      echo.forget();
    },
    arrived(): void {
      shownShore = 0;
      shownStorm = 0;
    },
    update(veiled: boolean = false): void {
      document.body.dataset['zoneKind'] = world.zone.kind;
      document.body.dataset['voidLight'] = world.zone.void !== null && world.zone.exits.some((exit): boolean => exit.hiddenWhenLocked && allHold(world, exit.requires)) ? 'on' : 'off';
      if (world.shift.x !== shift.x || world.shift.z !== shift.z) {
        if (world.zone.id === shiftZone) camera.shift(world.shift.x - shift.x, world.shift.z - shift.z);
        shift = { x: world.shift.x, z: world.shift.z };
      }
      shiftZone = world.zone.id;
      const wake: WakeState | null = world.wake;
      if (wake !== null && wake !== held) {
        held = wake;
        deps.overlays.send({ type: 'interrupt', cause: 'wake' });
      }
      if (wake !== null && !motion.matches) {
        const frame: WakeFrame = wakeFrame(wake.plan, wake.elapsed);
        camera.frame(frame.shot);
        lids ??= mountLids();
        wakeStyle.show(frame);
        if (lids !== null) showLids(lids, frame.lids > 0);
        document.body.dataset['wakeBlur'] = frame.blur > 0 ? 'on' : 'off';
        framed = true;
      } else if (framed) {
        camera.frame(null);
        wakeStyle.show(WAKE_CLEAR);
        if (lids !== null) showLids(lids, false);
        document.body.dataset['wakeBlur'] = 'off';
        framed = false;
      }
      document.body.dataset['waking'] = wake === null ? 'off' : 'on';
      const shore: VoidShore | null = world.zone.void?.shore ?? null;
      const depth: number = shore === null ? 0 : shoreLight(metresInland(world));
      if (firstWake(world)) lastFirstWake = world.time;
      else if (world.zone.void === null || (lastFirstWake !== null && world.time < lastFirstWake)) lastFirstWake = null;
      wakeAir = lastFirstWake === null ? 0 : wakeAirAfter(world.time - lastFirstWake);
      storm = stormOver(world);
      if (world.zone.void !== null && storm !== shownStorm) {
        shownStorm = storm;
        if (depth === 0) deps.setAmbience(blendAmbience(world.zone.ambience, WAKE_AMBIENCE, storm));
      }
      if (shore !== null && (Math.abs(depth - shownShore) >= OPENING.ambienceStep || (depth !== shownShore && (depth === 0 || depth === 1)))) {
        shownShore = depth;
        const inland: ZoneAmbience = storm === 0 ? world.zone.ambience : blendAmbience(world.zone.ambience, WAKE_AMBIENCE, storm);
        deps.setAmbience(blendAmbience(inland, shore.ambience, depth));
        deps.setRain(shore.rain * depth);
      }
      noticeBooks();
      pageVoice.update();
      followWorld(gate, world, reader.isOpen(), veiled);
      echo.update(world);
    },
  };
}
