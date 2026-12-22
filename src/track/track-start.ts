import type { PerfOutcome } from '../backend/perf-api.ts';
import { createBrowserEventsClient, pagePlay, pageRequests } from '../backend/browser.ts';
import type { EventsClient } from '../backend/events-api.ts';
import type { PlayerEventBody } from '../backend/api.ts';
import type { OverlayId } from '../hud/overlay-table.ts';
import { buildId } from '../perf/device-facts.ts';
import type { Command } from '../../sim/world/command-types.ts';
import type { World, WorldEvent } from '../../sim/world/types.ts';
import { createDoing } from './doing.ts';
import type { Doing } from './doing.ts';
import { emptyEventOutbox, eventsAnswered, eventsDue, queuedEvents, takeEvents } from './event-outbox.ts';
import type { EventHeader, EventOutbox, TakenEvents } from './event-outbox.ts';
import { acquisitionSource } from './acquisition.ts';
import { commandEvent, enteredEvent, openedPanels, PLAYER_EVENTS, pulseEvent, worldEvents } from './player-events.ts';
import { createRunTracker } from './run-tracker.ts';
import type { RunTracker } from './run-tracker.ts';

export interface TrackDeps {
  readonly serverUrl: string | undefined;
  readonly build: string | undefined;
  readonly world: World;
  readonly touch: boolean;
}

export interface Tracker {
  entered(): void;
  world(events: readonly WorldEvent[]): void;
  command(command: Command): void;
  overlays(visible: readonly OverlayId[]): void;
  frame(now: number, inPlay: boolean): void;
  during(since: number): string;
  report(events: readonly PlayerEventBody[]): void;
}

function nothing(): void {}

const SILENT: Tracker = { entered: nothing, world: nothing, command: nothing, overlays: nothing, frame: nothing, during: (): string => '', report: nothing };

export function startTracking(deps: TrackDeps): Tracker {
  const client: EventsClient | null = createBrowserEventsClient(deps.serverUrl);
  if (client === null) return SILENT;
  pageRequests.observeZone((): string => deps.world.zone.id);
  let box: EventOutbox = emptyEventOutbox(performance.now());
  const runs: RunTracker = createRunTracker();
  const doing: Doing = createDoing();
  let open: readonly OverlayId[] = [];
  let lastCommand: number = performance.now();
  let lastPulse: number = performance.now();
  const header = (): EventHeader => ({ play: pagePlay().id, build: buildId(deps.build), device: deps.touch ? 'phone' : 'desktop' });
  const add = (events: readonly PlayerEventBody[]): void => {
    box = queuedEvents(box, events);
  };
  const played = (events: readonly PlayerEventBody[]): void => {
    doing.noted(events, performance.now());
    add(events);
  };
  const deliver = async (taken: TakenEvents): Promise<void> => {
    const outcome: PerfOutcome = await client.send(taken.batch.text, taken.batch.anonymous);
    box = eventsAnswered(box, taken.batch, outcome, performance.now());
  };
  const pump = (final: boolean): void => {
    const now: number = performance.now();
    if (!eventsDue(box, now, final)) return;
    const taken: TakenEvents | null = takeEvents(box, header(), now);
    if (taken === null) return;
    box = taken.box;
    void deliver(taken);
  };
  document.addEventListener('visibilitychange', (): void => {
    if (document.hidden) {
      add(pageRequests.drain(Date.now()));
      pump(true);
    }
  });
  window.addEventListener('pagehide', (): void => {
    add(pageRequests.drain(Date.now()));
    const abandoned: PlayerEventBody | null = runs.abandon(deps.world, Date.now());
    if (abandoned !== null) add([abandoned]);
    pump(true);
  });
  return {
    entered(): void {
      lastPulse = performance.now();
      lastCommand = lastPulse;
      const at: number = Date.now();
      runs.entered(deps.world, at);
      add([enteredEvent(deps.world, at, acquisitionSource(window.location.search, document.referrer))]);
      pump(true);
    },
    world(events: readonly WorldEvent[]): void {
      played(worldEvents(events, deps.world, Date.now(), runs));
    },
    command(command: Command): void {
      lastCommand = performance.now();
      const tracked: PlayerEventBody | null = commandEvent(command, deps.world, Date.now());
      if (tracked !== null) played([tracked]);
    },
    overlays(visible: readonly OverlayId[]): void {
      played(openedPanels(open, visible, deps.world, Date.now()));
      doing.opened(visible);
      open = [...visible];
    },
    frame(now: number, inPlay: boolean): void {
      if (inPlay && now - lastPulse >= PLAYER_EVENTS.pulseMs) {
        lastPulse = now;
        add(pageRequests.drain(Date.now()));
        add([pulseEvent(deps.world, Date.now(), now - lastCommand)]);
      }
      if (box.queue.length > 0) pump(false);
    },
    during: (since: number): string => doing.during(since),
    report(events: readonly PlayerEventBody[]): void {
      add(events);
      pump(true);
    },
  };
}
