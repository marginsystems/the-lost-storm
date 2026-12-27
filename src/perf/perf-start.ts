import type { WebGLInfo, WebGLRenderer } from 'three';
import type { PerfEnd, PerfFactsBody, PerfWindowBody, PlayerEventBody } from '../backend/api.ts';
import { createBrowserPerfClient, pagePlay } from '../backend/browser.ts';
import { noteInConsole } from '../backend/console-log.ts';
import type { PerfClient, PerfOutcome } from '../backend/perf-api.ts';
import type { GraphicsSettings } from '../settings/settings.ts';
import type { QualityName } from '../mobile/quality.ts';
import type { World } from '../../sim/world/types.ts';
import { startCrashWatch } from './crash-start.ts';
import type { CrashWatch } from './crash-start.ts';
import { buildId, readDeviceFacts } from './device-facts.ts';
import { createFrameSampler } from './frame-sampler.ts';
import type { FrameSampler, PerfEvent } from './frame-sampler.ts';
import { createFreezeWatch } from './freeze-watch.ts';
import type { FrameStart, FreezeWatch, LongFrame } from './freeze-watch.ts';
import type { GpuTimer } from './gpu-timer.ts';
import { createGpuTimer } from './gpu-timer.ts';
import { watchLongFrames } from './long-frames.ts';
import { createSceneGaps, SCENE_GAPS, type GapSummary, type SceneGaps } from './scene-gaps.ts';
import { answered, due, emptyOutbox, queued, takeBatch } from './perf-outbox.ts';
import type { PerfHeader, PerfOutbox, Taken } from './perf-outbox.ts';

export interface DrawnScene {
  readonly width: number;
  readonly height: number;
  readonly pixelRatio: number;
}

export interface PerfDeps {
  readonly serverUrl: string | undefined;
  readonly build: string | undefined;
  readonly renderer: WebGLRenderer;
  readonly world: World;
  readonly touch: boolean;
  tier(): QualityName;
  drawn(): DrawnScene;
  graphics(): GraphicsSettings;
  inPlay(): boolean;
  during(since: number): string;
  report(events: readonly PlayerEventBody[]): void;
}

export interface PerfReports {
  frame(start: FrameStart, deferred: boolean): void;
  beforeRender(now: number): void;
  afterRender(): void;
  worked(ms: number, gpuQueued: number): void;
  note(event: PerfEvent): void;
  left(): void;
}

function nothing(): void {}

const SILENT: PerfReports = { frame: nothing, beforeRender: nothing, afterRender: nothing, worked: nothing, note: nothing, left: nothing };

function liveMonsters(world: World): number {
  let live: number = 0;
  for (let index: number = 0; index < world.monsters.length; index += 1) if (world.monsters[index]?.alive === true) live += 1;
  return live;
}

function startFreezeWatch(deps: PerfDeps): FreezeWatch {
  let watch: FreezeWatch | null = null;
  const explains: boolean = watchLongFrames((frame: LongFrame): void => watch?.longFrame(frame));
  watch = createFreezeWatch({
    explains,
    zone: (): string => deps.world.zone.id,
    monsters: (): number => liveMonsters(deps.world),
    during: (since: number): string => deps.during(since),
    clock: (): number => Date.now(),
    report: (event: PlayerEventBody): void => deps.report([event]),
  });
  return watch;
}

function localGaps(deps: PerfDeps): SceneGaps | undefined {
  if (typeof window === 'undefined' || new URLSearchParams(window.location.search).get(SCENE_GAPS.query) !== '1') return undefined;
  const gaps: SceneGaps = createSceneGaps((sample: PerfWindowBody, summary: GapSummary): void => {
    const { zone, ms, frames, p95, p99, end } = sample;
    const { width, height } = deps.drawn();
    noteInConsole(`Scene gaps ${JSON.stringify({ zone, ms, frames, p95, p99, end, canvas: [width, height], ...summary })}`);
  });
  window.addEventListener('resize', (): void => gaps.resized(performance.now()));
  return gaps;
}

function offlineReports(deps: PerfDeps, gaps: SceneGaps | undefined): PerfReports {
  if (gaps === undefined) return SILENT;
  const sampler: FrameSampler = createFrameSampler(nothing, gaps);
  document.addEventListener('visibilitychange', (): void => {
    if (document.hidden) sampler.end(performance.now(), 'hidden');
  });
  return {
    ...SILENT,
    frame(start: FrameStart, deferred: boolean): void {
      sampler.frame(start.now, deps.inPlay() && !document.hidden, deps.world.zone.id, 0, deferred, start.began);
    },
    worked: (ms: number, gpuQueued: number): void => sampler.worked(ms, gpuQueued),
    left: (): void => sampler.end(performance.now(), 'left'),
  };
}

export function startPerfReports(deps: PerfDeps): PerfReports {
  const client: PerfClient | null = createBrowserPerfClient(deps.serverUrl);
  const gaps: SceneGaps | undefined = localGaps(deps);
  if (client === null) return offlineReports(deps, gaps);
  const crashes: CrashWatch = startCrashWatch({ serverUrl: deps.serverUrl, build: deps.build, renderer: deps.renderer, world: deps.world, tier: (): string => deps.tier(), report: (events: readonly PlayerEventBody[]): void => deps.report(events) });
  const freezes: FreezeWatch = startFreezeWatch(deps);
  let info: WebGLInfo = deps.renderer.info;
  const canvas: HTMLCanvasElement = deps.renderer.domElement;
  const freshTimer = (): GpuTimer => {
    const context: WebGLRenderingContext | WebGL2RenderingContext = deps.renderer.getContext();
    return createGpuTimer(context instanceof WebGL2RenderingContext ? context : null);
  };
  let timer: GpuTimer = freshTimer();
  let box: PerfOutbox = emptyOutbox(performance.now());
  let facts: PerfFactsBody | null = null;
  let measuring: boolean = false;
  let drawn: boolean = false;
  let held: boolean = false;
  const header = (): PerfHeader => ({ play: pagePlay().id, build: buildId(deps.build), device: deps.touch ? 'phone' : 'desktop', tier: deps.tier() });
  const deliver = async (taken: Taken): Promise<void> => {
    const outcome: PerfOutcome = await client.send(taken.batch.text, taken.batch.anonymous);
    box = answered(box, taken.batch, outcome, performance.now());
  };
  const pump = (final: boolean): void => {
    const now: number = performance.now();
    if (!due(box, now, final)) return;
    if (facts === null && !deps.renderer.getContext().isContextLost()) facts = readDeviceFacts(deps.renderer, deps.graphics(), deps.touch);
    const taken: Taken | null = takeBatch(box, header(), facts, now);
    if (taken === null) return;
    box = taken.box;
    void deliver(taken);
  };
  const sampler: FrameSampler = createFrameSampler((window: PerfWindowBody): void => {
    box = queued(box, window);
  }, gaps);
  const finish = (reason: PerfEnd): void => {
    sampler.end(performance.now(), reason);
    pump(reason !== 'left');
  };
  document.addEventListener('visibilitychange', (): void => {
    if (!document.hidden) return;
    sampler.hidden();
    freezes.hidden();
    finish('hidden');
  });
  window.addEventListener('pagehide', (): void => finish('page'));
  canvas.addEventListener('webglcontextlost', (): void => sampler.note('lost'));
  canvas.addEventListener('webglcontextrestored', (): void => {
    sampler.note('restored');
    info = deps.renderer.info;
    timer = freshTimer();
  });
  return {
    frame(start: FrameStart, deferred: boolean): void {
      const { now } = start;
      drawn = false;
      const live: boolean = deps.inPlay() && document.visibilityState === 'visible';
      sampler.frame(now, live, deps.world.zone.id, liveMonsters(deps.world), deferred, start.began);
      const spent: number | null = timer.take();
      if (spent !== null) sampler.timed(spent);
      freezes.frame(now, live, start);
      crashes.frame(now);
      if (box.queue.length > 0) pump(false);
    },
    beforeRender(now: number): void {
      drawn = true;
      if (held) info.autoReset = true;
      held = false;
      measuring = info.autoReset && sampler.wantsMeasure(now);
      if (!measuring) return;
      held = true;
      info.autoReset = false;
      info.reset();
      timer.begin();
    },
    afterRender(): void {
      if (!measuring) return;
      measuring = false;
      timer.end();
      sampler.measured({ draws: info.render.calls, triangles: info.render.triangles, textures: info.memory.textures, geometries: info.memory.geometries, ...deps.drawn() });
      held = false;
      info.autoReset = true;
    },
    worked(ms: number, gpuQueued: number): void {
      sampler.worked(ms, gpuQueued);
      freezes.worked(ms, drawn);
    },
    note: (event: PerfEvent): void => sampler.note(event),
    left: (): void => finish('left'),
  };
}
