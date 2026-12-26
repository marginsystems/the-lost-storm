import { readEvents } from '../../sim/copy/events.ts';
import { applyFrame } from '../../sim/copy/frame.ts';
import type { Predictor } from '../../sim/copy/predict.ts';
import { createPredictor } from '../../sim/copy/predict.ts';
import type { CopyServerFrame } from '../../sim/copy/protocol.ts';
import type { Command } from '../../sim/world/command-types.ts';
import type { ZoneDef } from '../../sim/content/zone-types.ts';
import type { World, WorldEvent } from '../../sim/world/types.ts';

import { companions } from './companions.ts';
import type { Companions } from './companions.ts';

export interface CopyStep {
  readonly events: WorldEvent[];
  readonly broken: boolean;
}

export interface CopyPlay {
  apply(frames: readonly CopyServerFrame[], at: number): CopyStep;
  sent(seq: number, command: Command, at: number): void;
  foresee(command: Command, at: number): void;
  hero(): number | null;
  predictor(): Predictor;
}

function changedZone(events: readonly WorldEvent[]): boolean {
  return events.some((event: WorldEvent): boolean => event.type === 'zone_changed');
}

export function createCopyPlay(world: World, onSnap?: (metres: number) => void): CopyPlay {
  let hero: number | null = null;
  const others: Companions = companions(world);
  let fresh: boolean = false;
  const predictor: Predictor = createPredictor(onSnap);

  const applyOne = (frame: Extract<CopyServerFrame, { readonly type: 'copy_frame' }>, id: number, into: WorldEvent[], at: number): void => {
    const was: ZoneDef = world.zone;
    applyFrame(world, frame.frame, id);
    const heard: WorldEvent[] = readEvents(world, frame.events);
    const moved: boolean = fresh || world.zone !== was;
    if (moved && !changedZone(heard)) into.push({ type: 'zone_changed', from: was.id, to: world.zone.id });
    if (moved || changedZone(heard) || heard.some((event: WorldEvent): boolean => event.type === 'portal' && event.stage === 'arrived')) {
      others.reset();
      predictor.reset();
    }
    predictor.heard(world, frame.ack, at);
    fresh = false;
    into.push(...heard);
  };

  return {
    apply(frames: readonly CopyServerFrame[], at: number): CopyStep {
      const events: WorldEvent[] = [];
      others.restore();
      if (hero !== null) predictor.restore(world.player);
      for (const frame of frames) {
        switch (frame.type) {
          case 'copy_enter':
            hero = frame.hero;
            fresh = true;
            others.reset();
            predictor.reset();
            continue;
          case 'copy_left':
            hero = null;
            others.reset();
            predictor.reset();
            continue;
          case 'copy_frame':
            if (hero === null) continue;
            try {
              applyOne(frame, hero, events, at);
            } catch {
              hero = null;
              others.reset();
              predictor.reset();
              return { events, broken: true };
            }
            continue;
        }
      }
      if (hero !== null) {
        predictor.show(world, at);
        if (frames.length > 0) others.sample(at);
        others.show(at);
      }
      return { events, broken: false };
    },
    sent(seq: number, command: Command, at: number): void {
      if (hero !== null) predictor.sent(world, seq, command, at);
    },
    foresee(command: Command, at: number): void {
      if (hero !== null) predictor.foresee(world, command, at);
    },
    hero: (): number | null => hero,
    predictor: (): Predictor => predictor,
  };
}
