import type { WorldEvent } from '../sim/world/types.ts';
import type { Moment } from './render/time-moment.ts';
import { momentScale, NO_MOMENT, startMoment } from './render/time-moment.ts';
import { changesSave, urgentEvents } from './save-events.ts';

export interface PlayEventsDeps {
  readonly listeners: readonly ((events: readonly WorldEvent[]) => void)[];
  readonly play: (event: WorldEvent) => void;
  readonly hud: (events: readonly WorldEvent[]) => void;
  readonly takeMoment: () => boolean;
  readonly changed: () => void;
  readonly hurry: () => void;
  readonly wantCarried: () => void;
  readonly rewear: () => void;
  readonly seconds: () => number;
}

export interface PlayEvents {
  readonly present: (events: readonly WorldEvent[]) => void;
  readonly presentScene: (events: readonly WorldEvent[]) => void;
  readonly scale: (seconds: number) => number;
  readonly clearMoment: () => void;
}

export function createPlayEvents(deps: PlayEventsDeps): PlayEvents {
  let moment: Moment = NO_MOMENT;
  const presentScene = (events: readonly WorldEvent[]): void => {
    for (const listen of deps.listeners) listen(events);
    for (const event of events) deps.play(event);
    if (deps.takeMoment()) moment = startMoment(moment, deps.seconds());
    if (changesSave(events)) {
      deps.changed();
      deps.wantCarried();
    }
    if (events.some((event: WorldEvent): boolean => event.type === 'character_changed')) deps.rewear();
    if (urgentEvents(events)) deps.hurry();
  };
  return {
    presentScene,
    present(events: readonly WorldEvent[]): void {
      presentScene(events);
      deps.hud(events);
    },
    scale: (seconds: number): number => momentScale(moment, seconds),
    clearMoment(): void {
      moment = NO_MOMENT;
    },
  };
}
