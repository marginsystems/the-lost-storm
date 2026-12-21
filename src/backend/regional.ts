import { isFields } from '../../sim/content/read.ts';
import type { Fields } from '../../sim/content/read.ts';
import type { Timers } from './backend.ts';
import type { LiveSocket, SocketHandlers } from './live.ts';

export const REGIONAL = {
  watchMs: 1000,
  silentWatches: 5,
  noTicket: '00000000-0000-0000-0000-000000000000',
} as const;

function fields(text: unknown): Fields | null {
  if (typeof text !== 'string') return null;
  try {
    const data: unknown = JSON.parse(text);
    return isFields(data) ? data : null;
  } catch { return null; }
}

export function latency(samples: readonly number[]): number {
  const sorted: number[] = samples.toSorted((a: number, b: number): number => a - b);
  const median: number = sorted[Math.floor(sorted.length / 2)] ?? 0;
  return Math.max(1, Math.round(median + ((sorted.at(-1) ?? median) - median) / 4));
}

export interface Channel {
  readonly readyState: number;
  readonly bufferedAmount: number;
  addEventListener<K extends keyof WebSocketEventMap>(type: K, listener: (event: WebSocketEventMap[K]) => void): void;
  send(text: string): void;
  close(): void;
}

export function regionalSocket(main: Channel, handlers: SocketHandlers, connect: (endpoint: string) => Channel, now: () => number, timers: Timers): LiveSocket {
  let endpoint: string | null = null;
  let party: boolean = false;
  let edge: Channel | null = null;
  let recovering: boolean = false;
  let route: string | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  let id: number = 0;
  let ticket: string = '';
  let queued: { route: string; text: string }[] = [];
  let silent: number = 0;
  let unwatch: (() => void) | null = null;
  const ny: number[] = [];
  const sg: number[] = [];
  const stop = (): void => {
    if (timer !== null) clearInterval(timer);
    timer = null;
    if (ticket !== '' && main.readyState === WebSocket.OPEN) main.send(JSON.stringify({ type: 'region', ticket, ny: 0, sg: 0 }));
    ticket = '';
    edge?.close();
    edge = null;
    queued = [];
    route = null;
  };
  const askMain = (): void => {
    if (main.readyState !== WebSocket.OPEN) return;
    main.send(JSON.stringify({ type: 'region', ticket: REGIONAL.noTicket, ny: 0, sg: 0 }));
    main.send('{"type":"region_reset"}');
  };
  const recover = (): void => {
    const interrupted: boolean = route !== null || queued.length > 0;
    stop();
    if (!interrupted || recovering || main.readyState !== WebSocket.OPEN) return;
    recovering = true;
    askMain();
    watch();
  };
  const settle = (): void => {
    unwatch?.();
    unwatch = null;
    silent = 0;
  };
  const tick = (): void => {
    unwatch = null;
    if (route === null && !recovering) return;
    silent += 1;
    if (silent < REGIONAL.silentWatches) {
      unwatch = timers.after(REGIONAL.watchMs, tick);
      return;
    }
    if (recovering) {
      askMain();
      watch();
    } else recover();
  };
  const watch = (): void => {
    settle();
    unwatch = timers.after(REGIONAL.watchMs, tick);
  };
  const probe = (): void => {
    if (edge?.readyState !== WebSocket.OPEN || main.readyState !== WebSocket.OPEN) return;
    id = Math.ceil(now());
    const ping: string = JSON.stringify({ type: 'region_ping', id });
    edge.send(ping);
    main.send(ping);
  };
  const sample = (values: number[], pong: unknown): void => {
    if (pong !== id || ticket === '' || main.readyState !== WebSocket.OPEN) return;
    const elapsed: number = now() - id;
    if (elapsed > 4500) return;
    values.push(elapsed);
    if (values.length > 5) values.shift();
    if (ny.length < 3 || sg.length < 3) return;
    main.send(JSON.stringify({ type: 'region', ticket, ny: latency(ny), sg: latency(sg) }));
  };
  const start = (): void => {
    if (edge !== null || !party || endpoint === null || main.readyState !== WebSocket.OPEN) return;
    let socket: Channel;
    try { socket = connect(endpoint); } catch { return; }
    edge = socket;
    ticket = '';
    ny.length = sg.length = 0;
    socket.addEventListener('message', (event: MessageEvent<unknown>): void => {
      if (edge !== socket || typeof event.data !== 'string') return;
      const data: Fields | null = fields(event.data);
      if (data === null) return;
      if (data['type'] === 'ticket' && typeof data['ticket'] === 'string' && ticket === '') {
        ticket = data['ticket'];
        probe();
        timer = setInterval((): void => {
          if (ny.length < 3 || sg.length < 3 || now() - id >= 9000) probe();
        }, 1000);
      } else if (data['type'] === 'region_pong') sample(sg, data['id']);
      else if (data['type'] === 'copy_frame' && typeof data['route'] === 'string') {
        if (data['route'] === route) {
          silent = 0;
          handlers.message(event.data);
        } else if (queued.length < 60) queued.push({ route: data['route'], text: event.data });
        else recover();
      }
    });
    socket.addEventListener('close', (): void => {
      if (edge !== socket) return;
      recover();
    });
  };
  main.addEventListener('open', (): void => handlers.open());
  main.addEventListener('message', (event: MessageEvent<unknown>): void => {
    if (typeof event.data === 'string' && event.data.startsWith('{"type":"copy_frame"')) {
      handlers.message(event.data);
      return;
    }
    const data: Fields | null = fields(event.data);
    if (data?.['type'] === 'welcome') {
      if (edge !== null) stop();
      const url: unknown = data['regional'];
      endpoint = typeof url === 'string' && /^wss:\/\/[a-z0-9.-]+\/play$/.test(url) ? url : null;
    }
    if (data?.['type'] === 'party_state') {
      party = Array.isArray(data['members']) && data['members'].length > 1;
      if (!party && route === null) stop();
    }
    if (data?.['type'] === 'welcome' || data?.['type'] === 'party_state') start();
    if (data?.['type'] === 'region_pong') { sample(ny, data['id']); return; }
    if (data?.['type'] === 'copy_left') {
      recovering = false;
      route = null;
      queued = [];
      settle();
      if (!party) stop();
    }
    if (data?.['type'] === 'copy_enter') {
      route = typeof data['route'] === 'string' ? data['route'] : null;
      if (route !== null && (recovering || edge?.readyState !== WebSocket.OPEN)) { recover(); return; }
      recovering = false;
      if (route === null) settle();
      else watch();
    }
    handlers.message(event.data);
    if (data?.['type'] === 'copy_enter') {
      for (const saved of queued) if (saved.route === route) handlers.message(saved.text);
      queued = [];
    }
  });
  main.addEventListener('close', (event: CloseEvent): void => { settle(); stop(); handlers.closed(event.code); });
  return {
    pending: (): number => main.bufferedAmount + (edge?.bufferedAmount ?? 0),
    send(text: string): boolean {
      if (main.readyState !== WebSocket.OPEN) return false;
      if ((recovering || route !== null) && fields(text)?.['type'] === 'copy_command') {
        if (recovering || edge?.readyState !== WebSocket.OPEN) return false;
        edge.send(text);
      }
      else main.send(text);
      return true;
    },
    close(): void { settle(); stop(); main.close(); },
  };
}
