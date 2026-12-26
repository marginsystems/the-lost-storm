import type { LobbyEmotes } from './lobby-emotes.ts';
import type { ArrivalFraming } from './lobby-arrival.ts';

export const REACH = { side: 0.32, above: 0.46, below: 0.37 } as const;

export interface StageSpace {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export function lobbyFraming(width: number, height: number, space: StageSpace): ArrivalFraming {
  const span: number = Math.min(space.width / (2 * REACH.side), space.height / (REACH.above + REACH.below));
  const x: number = space.left + space.width / 2;
  const y: number = space.top + (space.height + span * (REACH.above - REACH.below)) / 2;
  return { across: x / width, down: 0.5 - y / height, zoom: span / height };
}

export function mountLobbyView(root: HTMLElement, emotes: Pick<LobbyEmotes, 'mount'>, update: (frame: ArrivalFraming) => void): void {
  const view: HTMLDivElement = document.createElement('div');
  view.className = 'lobby-view';
  const space: HTMLDivElement = document.createElement('div');
  space.className = 'lobby-space';
  view.append(space);
  emotes.mount(view);
  root.append(view);
  const measure = (): void => {
    const screen: DOMRect = root.getBoundingClientRect();
    const area: DOMRect = space.getBoundingClientRect();
    if (screen.width <= 0 || screen.height <= 0 || area.width <= 0 || area.height <= 0) return;
    update(lobbyFraming(screen.width, screen.height, {
      left: area.left - screen.left,
      top: area.top - screen.top,
      width: area.width,
      height: area.height,
    }));
  };
  const observer: ResizeObserver = new ResizeObserver(measure);
  observer.observe(root);
  observer.observe(space);
  measure();
}
