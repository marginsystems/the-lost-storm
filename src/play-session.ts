import type { LobbyFlow } from './lobby/lobby-flow.ts';

export interface PlaySession {
  readonly playing: boolean;
  readonly entered: boolean;
  readonly failed: boolean;
  readonly heroName: string | null;
  readonly lobby: LobbyFlow | null;
  readonly lobbyOpen: boolean;
  readonly lobbySteered: boolean;
  readonly arriving: boolean;
  readonly covering: boolean;
  readonly inWorld: boolean;
  readonly begin: () => void;
  readonly leave: () => void;
  readonly fail: () => void;
  readonly know: (entered: boolean) => void;
  readonly name: (heroName: string | null) => void;
  readonly attach: (lobby: LobbyFlow) => void;
}

export function createPlaySession(known: boolean): PlaySession {
  let playing: boolean = false;
  let entered: boolean = known;
  let failed: boolean = false;
  let heroName: string | null = null;
  let lobby: LobbyFlow | null = null;
  const lobbyOpen = (): boolean => lobby?.active === true;
  return {
    get playing(): boolean {
      return playing;
    },
    get entered(): boolean {
      return entered;
    },
    get failed(): boolean {
      return failed;
    },
    get heroName(): string | null {
      return heroName;
    },
    get lobby(): LobbyFlow | null {
      return lobby;
    },
    get lobbyOpen(): boolean {
      return lobbyOpen();
    },
    get lobbySteered(): boolean {
      return lobby?.steered() === true;
    },
    get arriving(): boolean {
      return lobby?.moving === true;
    },
    get covering(): boolean {
      return lobby?.covering === true;
    },
    get inWorld(): boolean {
      return playing && !lobbyOpen();
    },
    begin: (): void => {
      playing = true;
    },
    leave: (): void => {
      playing = false;
    },
    fail: (): void => {
      failed = true;
      playing = false;
    },
    know: (next: boolean): void => {
      entered = next;
    },
    name: (next: string | null): void => {
      heroName = next;
    },
    attach: (flow: LobbyFlow): void => {
      lobby = flow;
    },
  };
}
