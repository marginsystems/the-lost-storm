import { t } from '../../sim/text/translate.ts';
import type { CopyServerFrame } from '../../sim/copy/protocol.ts';
import type { Predictor } from '../../sim/copy/predict.ts';
import type { ZoneExit } from '../../sim/content/zone-types.ts';
import type { Command } from '../../sim/world/command-types.ts';
import type { World, WorldEvent } from '../../sim/world/types.ts';
import type { Timers } from '../backend/backend.ts';
import type { CopyFlow } from './copy-flow.ts';
import type { CopyPlay, CopyStep } from './copy-play.ts';
import type { CommandPace } from './command-pace.ts';
import { COMMAND_PACE, createCommandPace } from './command-pace.ts';
import { createCopyPlay } from './copy-play.ts';
import type { OwedReleases } from './owed-releases.ts';
import { createOwedReleases } from './owed-releases.ts';

export const COPY_GAME = {
  settleMs: 1500,
  steerMs: COMMAND_PACE.repeatMs,
} as const;

type HeldWalk = Extract<Command, { readonly type: 'move' | 'walk' }>;

function isWalk(command: Command): command is HeldWalk {
  return command.type === 'move' || command.type === 'walk';
}

function pressedSlots(commands: readonly Command[]): ReadonlySet<number> {
  return new Set<number>(commands.flatMap((command: Command): number[] => (command.type === 'hold' && command.down ? [command.slot] : [])));
}

function followsWalk(command: Command, pressed: ReadonlySet<number>): boolean {
  if (command.type === 'skill') return pressed.has(command.slot);
  return command.type !== 'hold' && command.type !== 'flask' && command.type !== 'steer';
}

function shutWay(world: World, exitId: string): string | null {
  if (world.party !== null && world.party.members[0] !== world.player.id) return t('The leader takes the party through exits. Use Teleport in the party panel to reach them.');
  const to: string | undefined = world.zone.exits.find((exit: ZoneExit): boolean => exit.id === exitId)?.to;
  const duel: boolean = to !== undefined && (world.content.zones.get(to)?.duel ?? null) !== null;
  return duel ? t('This duel is for one hero. Leave your party copy to fight it.') : null;
}

export interface CopyGame {
  diagnostics(): string;
  remote(): boolean;
  drives(): boolean;
  step(world: World, queue: Command[]): WorldEvent[];
  played(playing: boolean): void;
}

export interface CopyGameOptions {
  readonly flow: Pick<CopyFlow, 'phase' | 'remote' | 'drives' | 'command' | 'take' | 'correction' | 'resync' | 'leave' | 'subscribe'>;
  readonly reload: () => void;
  readonly timers: Timers;
  readonly clock: () => number;
}

export function startCopyGame(options: CopyGameOptions): CopyGame {
  const { flow } = options;
  let play: { readonly world: World; readonly copy: CopyPlay } | null = null;
  let latest: Extract<Command, { readonly type: 'steer' }> | null = null;
  let walk: HeldWalk | null = null;
  const pace: CommandPace = createCommandPace();
  const releases: OwedReleases = createOwedReleases();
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
        play = { world, copy: createCopyPlay(world, (metres: number): void => flow.correction?.(metres)) };
        latest = null;
        walk = null;
        pace.restart();
        releases.clear();
      }
      const { copy } = play;
      const at: number = options.clock();
      const notices: WorldEvent[] = [];
      const frames = flow.take();
      if (frames.some((frame: CopyServerFrame): boolean => frame.type !== 'copy_frame')) {
        latest = null;
        walk = null;
        copy.predictor().forgo();
        pace.restart();
      }
      const send = (command: Command): boolean => {
        const seq: number | null = flow.command(command);
        releases.tried(command, seq);
        if (seq === null) return false;
        pace.sent(command.type === 'steer' ? 'steer' : isWalk(command) ? 'walk' : null, at);
        copy.sent(seq, command, at);
        return true;
      };
      for (const frame of frames) {
        if (frame.type === 'copy_frame') releases.heard(frame.ack);
        else releases.rerouted();
      }
      for (const release of releases.owed()) if (!send(release)) break;
      const catchUp = (): void => {
        if (walk !== null && send(walk)) walk = null;
      };
      if (latest !== null && !queue.some((command: Command): boolean => command.type === 'steer' || command.type === 'hold' || command.type === 'stop' || command.type === 'skill') && pace.due('steer', at)) queue.unshift(latest);
      const commands: Command[] = queue.splice(0, queue.length);
      const pressed: ReadonlySet<number> = pressedSlots(commands);
      if (walk !== null && pace.due('walk', at) && !commands.some((command: Command): boolean => isWalk(command) || command.type === 'stop')) catchUp();
      for (const command of commands) {
        const shut: string | null = command.type === 'travel' ? shutWay(world, command.exit) : null;
        if (command.type === 'travel' && shut !== null) {
          notices.push({ type: 'exit_locked', exit: command.exit, hint: shut });
          continue;
        }
        if (command.type === 'steer') {
          latest = command;
          if (!pace.due('steer', at)) continue;
        }
        if (isWalk(command) && command.held) {
          walk = command;
          if (pace.due('walk', at)) catchUp();
          else copy.foresee(command, at);
          continue;
        }
        if (isWalk(command) || command.type === 'stop') walk = null;
        else if (walk !== null && followsWalk(command, pressed)) catchUp();
        if (command.type === 'hold' || command.type === 'stop' || command.type === 'skill') latest = null;
        if (send(command) && command.type === 'steer') latest = null;
      }
      for (const frame of frames) dropped = frame.type === 'copy_frame' ? frame.dropped ?? null : null;
      const step: CopyStep = copy.apply(frames, at);
      if (step.broken || step.events.some((event: WorldEvent): boolean => event.type === 'zone_changed' || event.type === 'portal')) {
        latest = null;
        walk = null;
        copy.predictor().forgo();
      }
      if (step.broken) flow.resync();
      else if (frames.length > 0) {
        const offset = copy.predictor().offset();
        flow.correction?.(Math.hypot(offset.x, offset.z));
      }
      return notices.concat(step.events);
    },
    played(playing: boolean): void {
      if (wasPlaying && !playing && flow.drives()) flow.leave();
      wasPlaying = playing;
    },
  };
}
