import { combatSamples } from './combat-samples.ts';
import type { CombatSamples } from './combat-samples.ts';
import type { CopyLeft, CopyServerFrame } from '../../sim/copy/protocol.ts';
import { copyCommandFrame, copyEnterFrame, copyLeaveFrame } from '../../sim/copy/protocol.ts';
import type { Command } from '../../sim/world/command-types.ts';
import { key, t } from '../../sim/text/translate.ts';
import type { Live, LiveEvent } from '../backend/live.ts';

export const COPY_FLOW = {
  unsent: key('Not connected. Try again in a moment.'),
  noParty: key('Join a party first.'),
  unsaved: key('Your progress has not reached the server yet. Try again in a moment.'),
  refused: key('The party copy could not be opened.'),
  closed: key('The party copy closed.'),
  returning: key('Returning to your own world.'),
  heldFrames: 600,
} as const;

export type CopyPhase =
  | { readonly kind: 'off' }
  | { readonly kind: 'saving' }
  | { readonly kind: 'asking' }
  | { readonly kind: 'in'; readonly zone: string; readonly hero: number }
  | { readonly kind: 'left'; readonly reason: CopyLeft };

export interface CopyFlowOptions {
  readonly live: Pick<Live, 'canCopy' | 'copy' | 'subscribe'>;
  readonly inParty: () => boolean;
  readonly save: () => Promise<boolean>;
}

export interface CopyFlow {
  phase(): CopyPhase;
  available(): boolean;
  remote(): boolean;
  drives(): boolean;
  enter(): Promise<boolean>;
  leave(): void;
  command(command: Command): number | null;
  take(): CopyServerFrame[];
  resync(): void;
  correction?(metres: number): void;
  subscribe(listener: () => void): () => void;
  onNote(listener: (text: string) => void): () => void;
}

export type PartyCopy = Pick<CopyFlow, 'phase' | 'available' | 'enter' | 'leave' | 'subscribe'>;

const OFF: CopyPhase = { kind: 'off' };

function tell<T>(listeners: ReadonlySet<(value: T) => void>, value: T): void {
  for (const listener of listeners) {
    try {
      listener(value);
    } catch {
      continue;
    }
  }
}

function refusalNote(reason: CopyLeft): string | null {
  switch (reason) {
    case 'refused':
      return COPY_FLOW.refused;
    case 'closed':
      return COPY_FLOW.closed;
    case 'left':
      return null;
  }
  return null;
}

export function createCopyFlow(options: CopyFlowOptions): CopyFlow {
  const { live } = options;
  const samples: CombatSamples = combatSamples((text: string): void => { live.copy(text); });
  const listeners: Set<() => void> = new Set<() => void>();
  const noteListeners: Set<(text: string) => void> = new Set<(text: string) => void>();
  let phase: CopyPhase = OFF;
  let held: CopyServerFrame[] = [];
  let waitingForEntry: boolean = false;
  let cancelled: boolean = false;
  let sequence: number = 0;
  let nextFrame: number = 1;

  const current = (): CopyPhase => phase;

  const set = (next: CopyPhase): void => {
    if (next === phase) return;
    phase = next;
    tell(listeners, undefined);
  };

  const note = (text: string | null): void => {
    if (text !== null) tell(noteListeners, t(text));
  };

  const goHome = (): void => {
    held = [];
    waitingForEntry = false;
    set({ kind: 'left', reason: 'left' });
    note(COPY_FLOW.returning);
  };

  const askAgain = (): void => {
    held = [];
    waitingForEntry = true;
    if (live.copy(copyEnterFrame())) return;
    if (phase.kind === 'in') {
      goHome();
      return;
    }
    waitingForEntry = false;
    cancelled = false;
    set(OFF);
    note(COPY_FLOW.unsent);
  };

  const leaveInside = (): void => {
    cancelled = true;
    if (!live.copy(copyLeaveFrame(samples.finish(performance.now())))) goHome();
  };

  const receive = (frame: CopyServerFrame, bytes: number): void => {
    switch (frame.type) {
      case 'copy_enter':
        if (phase.kind !== 'asking' && phase.kind !== 'in') return;
        waitingForEntry = false;
        nextFrame = 1;
        samples.frame(frame, performance.now(), bytes);
        held = [frame];
        set({ kind: 'in', zone: frame.zone, hero: frame.hero });
        if (cancelled) leaveInside();
        return;
      case 'copy_frame':
        if (phase.kind !== 'in' || waitingForEntry) return;
        if (frame.frameSeq !== undefined && frame.frameSeq !== nextFrame) {
          askAgain();
          return;
        }
        nextFrame += 1;
        if (held.length >= COPY_FLOW.heldFrames) {
          askAgain();
          return;
        }
        samples.frame(frame, performance.now(), bytes);
        held.push(frame);
        return;
      case 'copy_left':
        samples.frame(frame, performance.now(), bytes);
        if (phase.kind === 'asking') {
          waitingForEntry = false;
          set(OFF);
          if (!cancelled) note(refusalNote(frame.reason));
          cancelled = false;
          return;
        }
        if (phase.kind !== 'in') return;
        waitingForEntry = false;
        held = [];
        set({ kind: 'left', reason: frame.reason });
        note(cancelled ? COPY_FLOW.returning : (refusalNote(frame.reason) ?? COPY_FLOW.returning));
        return;
    }
  };

  live.subscribe((event: LiveEvent): void => {
    switch (event.type) {
      case 'welcome':
        if (phase.kind === 'asking' || phase.kind === 'in') askAgain();
        return;
      case 'copy':
        receive(event.frame, event.bytes ?? 0);
        return;
      case 'gone':
        if (phase.kind === 'in') samples.reconnect(performance.now());
        if (phase.kind === 'asking' && cancelled) {
          cancelled = false;
          waitingForEntry = false;
          set(OFF);
        }
        return;
      case 'present':
      case 'said':
      case 'refused':
      case 'whisper':
      case 'unsent':
      case 'joined':
      case 'left':
      case 'look':
      case 'supporter':
      case 'moves':
      case 'thinking':
      case 'friends':
      case 'trade':
      case 'auction_sold':
      case 'party':
      case 'voice':
      case 'teleport':
      case 'drops':
      case 'fx':
      case 'release':
      case 'update_notice':
      case 'away':
        return;
    }
  });

  return {
    phase: current,
    available: (): boolean => live.canCopy() && options.inParty(),
    remote: (): boolean => phase.kind === 'asking' || phase.kind === 'in' || phase.kind === 'left',
    drives: (): boolean => phase.kind !== 'off',
    async enter(): Promise<boolean> {
      if (phase.kind !== 'off') return false;
      if (!live.canCopy()) {
        note(COPY_FLOW.unsent);
        return false;
      }
      if (!options.inParty()) {
        note(COPY_FLOW.noParty);
        return false;
      }
      set({ kind: 'saving' });
      const saved: boolean = await options.save().catch((): boolean => false);
      if (current().kind !== 'saving') return false;
      if (!saved) {
        set(OFF);
        note(COPY_FLOW.unsaved);
        return false;
      }
      if (!live.copy(copyEnterFrame())) {
        set(OFF);
        note(COPY_FLOW.unsent);
        return false;
      }
      held = [];
      waitingForEntry = true;
      cancelled = false;
      set({ kind: 'asking' });
      return true;
    },
    leave(): void {
      switch (phase.kind) {
        case 'saving':
          set(OFF);
          return;
        case 'asking':
          cancelled = true;
          return;
        case 'in':
          leaveInside();
          return;
        case 'off':
        case 'left':
          return;
      }
    },
    command(command: Command): number | null {
      if (phase.kind !== 'in' || waitingForEntry) return null;
      const seq: number = sequence + 1;
      if (!live.copy(copyCommandFrame(command, seq))) return null;
      samples.sent(seq, performance.now());
      sequence = seq;
      return seq;
    },
    take(): CopyServerFrame[] {
      const taken: CopyServerFrame[] = held;
      held = [];
      return taken;
    },
    correction: (metres: number): void => samples.correction(metres),
    resync(): void {
      if (phase.kind === 'in') askAgain();
    },
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return (): void => {
        listeners.delete(listener);
      };
    },
    onNote(listener: (text: string) => void): () => void {
      noteListeners.add(listener);
      return (): void => {
        noteListeners.delete(listener);
      };
    },
  };
}

export function joinShown(phase: CopyPhase, available: boolean, online: boolean): boolean {
  return phase.kind === 'off' && available && online;
}

export function returnShown(phase: CopyPhase): boolean {
  return phase.kind === 'asking' || phase.kind === 'in';
}
