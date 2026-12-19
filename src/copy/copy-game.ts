import { t } from '../../sim/text/translate.ts';
import type { CopyServerFrame } from '../../sim/copy/protocol.ts';
import type { Predictor } from '../../sim/copy/predict.ts';
import type { Command } from '../../sim/world/command-types.ts';
import type { World, WorldEvent } from '../../sim/world/types.ts';
import type { Timers } from '../backend/backend.ts';
import type { CopyFlow } from './copy-flow.ts';
import type { CopyPlay, CopyStep } from './copy-play.ts';
import { createCopyPlay } from './copy-play.ts';

export const COPY_GAME = {
  settleMs: 1500,
  steerMs: 50,
} as const;

export interface CopyGame {
  diagnostics(): string;
  remote(): boolean;
  drives(): boolean;
  step(world: World, queue: Command[]): WorldEvent[];
  played(playing: boolean): void;
}

export interface CopyGameOptions {
  readonly flow: Pick<CopyFlow, 'phase' | 'remote' | 'drives' | 'command' | 'take' | 'resync' | 'leave' | 'subscribe'>;
  readonly reload: () => void;
  readonly timers: Timers;
  readonly clock: () => number;
}

export function startCopyGame(options: CopyGameOptions): CopyGame {
  const { flow } = options;
  let play: { readonly world: World; readonly copy: CopyPlay } | null = null;
  let latest: Extract<Command, { readonly type: 'steer' }> | null = null;
  let steerAt: number = -Infinity;
  let dropped: number | null = null;
  let returning: boolean = false;
  let wasPlaying: boolean = false;
  flow.subscribe((): void => {
    if (returning || flow.phase().kind !== 'left') return;
    returning = true;
    options.timers.after(COPY_GAME.settleMs, options.reload);
  });
  return {
    diagnostics(): string {
      if (play === null || !flow.drives() || play.copy.hero() === null) return '';
      const prediction: Predictor = play.copy.predictor();
      const rtt: number | null = prediction.latency();
      const offset = prediction.offset();
      return t(' · RTT {ms} ms · pending {pending} · dropped {drops} · correction {distance} m', {
        ms: rtt === null ? '–' : String(Math.round(rtt)),
        pending: String(prediction.pending()),
        drops: dropped === null ? '–' : String(dropped),
        distance: Math.hypot(offset.x, offset.z).toFixed(2),
      });
    },
    remote: (): boolean => flow.remote(),
    drives: (): boolean => flow.drives(),
    step(world: World, queue: Command[]): WorldEvent[] {
      if (play?.world !== world) {
        play = { world, copy: createCopyPlay(world) };
        latest = null;
        steerAt = -Infinity;
      }
      const at: number = options.clock();
      const notices: WorldEvent[] = [];
      const frames = flow.take();
      if (frames.some((frame: CopyServerFrame): boolean => frame.type !== 'copy_frame')) {
        latest = null;
        steerAt = -Infinity;
      }
      if (latest !== null && !queue.some((command: Command): boolean => command.type === 'steer' || command.type === 'hold' || command.type === 'stop' || command.type === 'skill') && at - steerAt >= COPY_GAME.steerMs) queue.unshift(latest);
      for (const command of queue.splice(0, queue.length)) {
        if (command.type === 'travel' && world.party !== null && world.party.members[0] !== world.player.id) {
          notices.push({ type: 'exit_locked', exit: command.exit, hint: t('The leader takes the party through exits. Use Teleport in the party panel to reach them.') });
          continue;
        }
        if (command.type === 'steer') {
          latest = command;
          if (at - steerAt < COPY_GAME.steerMs) continue;
        }
        if (command.type === 'hold' || command.type === 'stop' || command.type === 'skill') latest = null;
        const seq: number | null = flow.command(command);
        if (seq !== null) {
          if (command.type === 'steer') {
            steerAt = at;
            latest = null;
          }
          play.copy.sent(seq, command, at);
        }
      }
      for (const frame of frames) dropped = frame.type === 'copy_frame' ? frame.dropped ?? null : null;
      const step: CopyStep = play.copy.apply(frames, at);
      if (step.broken || step.events.some((event: WorldEvent): boolean => event.type === 'zone_changed' || event.type === 'portal')) latest = null;
      if (step.broken) flow.resync();
      return notices.concat(step.events);
    },
    played(playing: boolean): void {
      if (wasPlaying && !playing && flow.drives()) flow.leave();
      wasPlaying = playing;
    },
  };
}
