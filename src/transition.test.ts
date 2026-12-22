import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color, Fog, Scene } from 'three';
import type { Content, ZoneAmbience } from '../sim/content/types.ts';
import { loadContent } from '../sim/content/content.ts';
import type { Timers } from './backend/backend.ts';
import type { BuiltZone, TransitionReport, Veil, ZoneTransition } from './transition.ts';
import { cleanFrameLimit, createZoneTransition, isLight, TRANSITION, veilColour } from './transition.ts';

const content: Content = loadContent();
const BUILT: BuiltZone = { ready: Promise.resolve() };
const HALL_NIGHT: string = ambienceOf('hall_of_time').background;

void test('entering the Hall from the white In-Between fades through the Hall night, never through white', (): void => {
  assert.equal(veilColour(content.zones, [{ type: 'zone_changed', from: 'between', to: 'hall_of_time' }]), HALL_NIGHT);
  assert.equal(isLight(HALL_NIGHT), false);
});

void test('leaving a dark zone for a light one fades through the dark side', (): void => {
  assert.equal(veilColour(content.zones, [{ type: 'zone_changed', from: 'hall_of_time', to: 'between' }]), HALL_NIGHT);
});

void test('between two dark zones the fade takes the colour of the zone being entered', (): void => {
  assert.equal(veilColour(content.zones, [{ type: 'zone_changed', from: 'hideout', to: 'hall_of_time' }]), HALL_NIGHT);
});

void test('with no zone change, or an unknown zone on either side, the fade keeps its own dark', (): void => {
  assert.equal(veilColour(content.zones, []), null);
  assert.equal(veilColour(content.zones, [{ type: 'zone_changed', from: 'nowhere', to: 'between' }]), null);
  assert.equal(veilColour(content.zones, [{ type: 'zone_changed', from: 'between', to: 'nowhere' }]), null);
});

interface FakeVeil extends Veil {
  readonly log: string[];
  finishCover(): void;
  finishHold(): void;
  finishLift(): void;
}

function fakeVeil(held: boolean = false): FakeVeil {
  const log: string[] = [];
  const holds: (() => void)[] = [];
  const covers: (() => void)[] = [];
  const lifts: (() => void)[] = [];
  return {
    log,
    cover(colour: string | null): Promise<void> {
      log.push(`cover ${colour ?? 'none'}`);
      return new Promise<void>((resolve: () => void): void => {
        covers.push(resolve);
      });
    },
    hold(): Promise<void> {
      log.push('hold');
      if (!held) return Promise.resolve();
      return new Promise<void>((resolve: () => void): void => {
        holds.push(resolve);
      });
    },
    lift(): Promise<void> {
      log.push('lift');
      return new Promise<void>((resolve: () => void): void => {
        lifts.push(resolve);
      });
    },
    finishCover(): void {
      for (const done of covers.splice(0)) done();
    },
    finishHold(): void {
      for (const done of holds.splice(0)) done();
    },
    finishLift(): void {
      for (const done of lifts.splice(0)) done();
    },
  };
}

function revealOf(run: Harness): () => void {
  return (): void => {
    run.veil.log.push('reveal');
  };
}

interface Harness {
  readonly veil: FakeVeil;
  readonly transition: ZoneTransition;
  readonly reports: TransitionReport[];
  readonly errors: unknown[];
  readonly due: (() => void)[];
  advance(ms: number): void;
}

function harness(held: boolean = false): Harness {
  const veil: FakeVeil = fakeVeil(held);
  const reports: TransitionReport[] = [];
  const errors: unknown[] = [];
  const due: (() => void)[] = [];
  let clock: number = 0;
  const timers: Timers = {
    after(_ms: number, task: () => void): () => void {
      due.push(task);
      return (): void => {
        const index: number = due.indexOf(task);
        if (index >= 0) due.splice(index, 1);
      };
    },
  };
  const transition: ZoneTransition = createZoneTransition({
    veil,
    timers,
    now: (): number => clock,
    onError: (error: unknown): void => {
      errors.push(error);
    },
    onReport: (report: TransitionReport): void => {
      reports.push(report);
    },
  });
  return {
    veil,
    transition,
    reports,
    errors,
    due,
    advance(ms: number): void {
      clock += ms;
      transition.frame(ms);
    },
  };
}

function only(reports: readonly TransitionReport[]): TransitionReport {
  const [first] = reports;
  if (first === undefined) throw new Error('no transition was reported');
  return first;
}

function settle(): Promise<void> {
  return new Promise<void>((resolve: () => void): void => {
    setImmediate(resolve);
  });
}

function cleanFrames(run: Harness, count: number): void {
  for (let index: number = 0; index < count; index += 1) run.advance(TRANSITION.cleanFrameMs - 6);
}

void test('the new zone is built only once the veil fully covers the old one', async (): Promise<void> => {
  const run: Harness = harness();
  const built: string[] = [];
  run.transition.begin((): Promise<BuiltZone> => {
    built.push('built');
    return Promise.resolve(BUILT);
  }, '#1c2534', revealOf(run));
  await settle();
  assert.deepEqual(run.veil.log, ['cover #1c2534']);
  assert.deepEqual(built, []);
  assert.equal(run.transition.blocking, true);
  assert.equal(run.transition.presenting, false);
  run.veil.finishCover();
  await settle();
  assert.deepEqual(built, ['built']);
});

function ambienceOf(id: string): ZoneAmbience {
  const ambience: ZoneAmbience | undefined = content.zones.get(id)?.ambience;
  if (ambience === undefined) throw new Error(`no zone ${id}`);
  return ambience;
}

function dress(scene: Scene, ambience: ZoneAmbience): void {
  scene.background = new Color(ambience.background);
  scene.fog = new Fog(ambience.background, ambience.fogNear, ambience.fogFar);
}

function looks(scene: Scene): string {
  const background: string = scene.background instanceof Color ? scene.background.getHexString() : 'none';
  const fog: string = scene.fog instanceof Fog ? `${scene.fog.color.getHexString()} ${scene.fog.near} ${scene.fog.far}` : 'none';
  return `${background} | ${fog}`;
}

void test('while the veil is still coming down the scene keeps the old zone background and fog, whatever the world already says', async (): Promise<void> => {
  const run: Harness = harness();
  const scene: Scene = new Scene();
  dress(scene, ambienceOf('between'));
  const before: string = looks(scene);
  const world: { zone: string } = { zone: 'between' };
  const frame = (ms: number): void => {
    run.advance(ms);
    if (run.transition.presenting) dress(scene, ambienceOf(world.zone));
  };
  world.zone = 'hall_of_time';
  run.transition.begin((): Promise<BuiltZone> => {
    dress(scene, ambienceOf('hall_of_time'));
    return Promise.resolve(BUILT);
  }, veilColour(content.zones, [{ type: 'zone_changed', from: 'between', to: 'hall_of_time' }]), revealOf(run));
  const seen: string[] = [];
  for (let index: number = 0; index < 20; index += 1) {
    frame(16);
    seen.push(looks(scene));
  }
  await settle();
  for (let index: number = 0; index < 20; index += 1) {
    frame(16);
    seen.push(looks(scene));
  }
  await settle();
  frame(16);
  seen.push(looks(scene));
  assert.deepEqual(new Set(seen), new Set([before]));
  run.veil.finishCover();
  await settle();
  frame(16);
  assert.notEqual(looks(scene), before);
});

void test('the veil lifts, and the HUD hears of the new zone, only after the new zone has drawn several clean frames in a row', async (): Promise<void> => {
  const run: Harness = harness();
  run.transition.begin((): Promise<BuiltZone> => Promise.resolve(BUILT), null, revealOf(run));
  run.veil.finishCover();
  await settle();
  assert.equal(run.transition.presenting, true);
  assert.equal(run.transition.blocking, true);
  cleanFrames(run, TRANSITION.cleanFrames - 1);
  run.advance(TRANSITION.cleanFrameMs * 4);
  cleanFrames(run, TRANSITION.cleanFrames - 1);
  await settle();
  assert.deepEqual(run.veil.log.slice(1), []);
  cleanFrames(run, 1);
  await settle();
  assert.deepEqual(run.veil.log.slice(1), ['reveal']);
  assert.equal(run.transition.blocking, true);
  cleanFrames(run, TRANSITION.revealFrames - 1);
  run.advance(TRANSITION.cleanFrameMs * 4);
  cleanFrames(run, TRANSITION.revealFrames - 1);
  await settle();
  assert.deepEqual(run.veil.log.slice(1), ['reveal']);
  cleanFrames(run, 1);
  await settle();
  assert.deepEqual(run.veil.log.slice(1), ['reveal', 'hold', 'lift']);
  assert.equal(run.transition.blocking, false);
  run.veil.finishLift();
  await settle();
  assert.equal(run.reports.length, 1);
  assert.equal(only(run.reports).settled, true);
  assert.equal(only(run.reports).worstHiddenMs, TRANSITION.cleanFrameMs * 4);
});

void test('a zone that never draws clean frames still lifts the veil after the cap', async (): Promise<void> => {
  const run: Harness = harness();
  run.transition.begin((): Promise<BuiltZone> => Promise.resolve(BUILT), null, revealOf(run));
  run.veil.finishCover();
  await settle();
  run.advance(TRANSITION.cleanFrameMs * 3);
  assert.equal(run.due.length, 1);
  for (const task of run.due.splice(0)) task();
  await settle();
  assert.deepEqual(run.veil.log.slice(1), ['reveal']);
  run.advance(TRANSITION.cleanFrameMs * 3);
  assert.equal(run.due.length, 1);
  for (const task of run.due.splice(0)) task();
  await settle();
  assert.deepEqual(run.veil.log.slice(1), ['reveal', 'hold', 'lift']);
  run.veil.finishLift();
  await settle();
  assert.equal(only(run.reports).settled, false);
});

void test('frames while the veil comes and goes count as seen, frames behind it as hidden', async (): Promise<void> => {
  const run: Harness = harness();
  run.transition.begin((): Promise<BuiltZone> => Promise.resolve(BUILT), null, revealOf(run));
  run.advance(17);
  run.veil.finishCover();
  await settle();
  run.advance(300);
  cleanFrames(run, TRANSITION.cleanFrames);
  await settle();
  cleanFrames(run, TRANSITION.revealFrames);
  await settle();
  run.advance(19);
  run.veil.finishLift();
  await settle();
  assert.equal(only(run.reports).worstShownMs, 19);
  assert.equal(only(run.reports).worstHiddenMs, 300);
  assert.equal(run.due.length, 0);
});

void test('a failed build lifts the veil, reports the error and leaves the transition ready again', async (): Promise<void> => {
  const run: Harness = harness();
  run.transition.begin((): Promise<BuiltZone> => Promise.reject(new Error('no models')), null, revealOf(run));
  run.veil.finishCover();
  await settle();
  assert.equal(run.errors.length, 1);
  assert.deepEqual(run.veil.log.slice(1), ['lift']);
  assert.equal(run.transition.blocking, false);
  run.transition.begin((): Promise<BuiltZone> => Promise.resolve(BUILT), '#d9dcdf', revealOf(run));
  assert.equal(run.veil.log.at(-1), 'cover #d9dcdf');
});

void test('a second zone change while one is under way is ignored', async (): Promise<void> => {
  const run: Harness = harness();
  run.transition.begin((): Promise<BuiltZone> => Promise.resolve(BUILT), null, revealOf(run));
  run.transition.begin((): Promise<BuiltZone> => Promise.resolve(BUILT), '#d9dcdf', revealOf(run));
  await settle();
  assert.deepEqual(run.veil.log, ['cover none']);
});

void test('light zone colours are told from dark ones by their luminance', (): void => {
  assert.equal(isLight('#d9dcdf'), true);
  assert.equal(isLight('#1c2534'), false);
  assert.equal(isLight(null), false);
  assert.equal(isLight('steelblue'), false);
});

void test('a clean frame is judged against how the game was running before the change', (): void => {
  assert.equal(cleanFrameLimit([]), TRANSITION.cleanFrameMs);
  assert.equal(cleanFrameLimit([12, 13, 12]), TRANSITION.cleanFrameMs);
  assert.equal(cleanFrameLimit([33, 34, 33]), 33 * TRANSITION.slackOverTypical);
});

void test('the veil lifts only when the loading mark lets it go, at the end of a cycle', async (): Promise<void> => {
  const run: Harness = harness(true);
  run.transition.begin((): Promise<BuiltZone> => Promise.resolve(BUILT), null, revealOf(run));
  run.veil.finishCover();
  await settle();
  cleanFrames(run, TRANSITION.cleanFrames);
  await settle();
  cleanFrames(run, TRANSITION.revealFrames);
  await settle();
  assert.deepEqual(run.veil.log.slice(1), ['reveal', 'hold']);
  assert.equal(run.transition.blocking, true);
  run.advance(300);
  run.veil.finishHold();
  await settle();
  assert.deepEqual(run.veil.log.slice(1), ['reveal', 'hold', 'lift']);
  run.veil.finishLift();
  await settle();
  assert.equal(only(run.reports).holdMs, 300);
});
