import type { Vec2 } from '../sim/math.ts';
import { floorOf, PATH } from '../sim/world/descent-path.ts';
import type { Fork } from '../sim/world/descent-path.ts';
import type { World } from '../sim/world/types.ts';
import type { DebugHandle } from '../src/debug-handle.ts';

export const REACH = {
  zone: 'still_reach', seed: 23, depth: 5, width: 1728, height: 918, ratio: 2,
  leg: 6, invulnerable: 500, settle: 2, warmup: 6, turnMs: 2300, pollMs: 250, timeoutMs: 270000,
} as const;

type Controls = Pick<DebugHandle, 'world' | 'send'>;

export function startReach({ world, send }: Controls): () => void {
  const { player, rng } = world;
  player.level = world.content.runTable.minLevel;
  if (!player.waypoints.includes(REACH.zone)) player.waypoints.push(REACH.zone);
  world.run.unlocked = REACH.depth;
  world.service = { kind: 'descent', owner: 'descent_table', anchor: { ...player.pos } };
  const original = { ...rng };
  const restore = (): void => {
    Object.assign(rng, original);
  };
  rng.int = (min: number, max: number): number => {
    if (min !== 1 || max !== PATH.seedMax) return original.int(min, max);
    restore();
    return REACH.seed;
  };
  send({ type: 'set_out', setup: { zone: REACH.zone, depth: REACH.depth, pins: [], route: { seed: 0, choices: [] } } });
  return restore;
}

export function reachFork(world: World): Fork {
  const fork: Fork | undefined = floorOf(world.zone)?.forks[0];
  const route = world.run.active?.route;
  if (world.zone.id !== REACH.zone || route?.layout !== 2 || route.seed !== REACH.seed || fork === undefined) throw new Error('Expected the Stilled Reach replay floor');
  return fork;
}

export function reachLeg(fork: Fork, forward: boolean): Vec2 {
  return { x: fork.left, z: fork.cut + (forward ? -REACH.leg : REACH.leg) };
}

function replay(): void {
  if (!import.meta.env.DEV || (import.meta.env.VITE_SERVER_URL ?? '') !== '' || new URL(location.href).searchParams.get('mute') !== '1') throw new Error('Use a disposable, muted offline dev profile');
  const app = document.getElementById('app');
  const canvas = document.getElementById('scene');
  if (app === null || !(canvas instanceof HTMLCanvasElement)) throw new Error('Missing the game canvas');
  Object.assign(app.style, { width: `${REACH.width}px`, height: `${REACH.height}px`, margin: 'auto' });
  const started: number = performance.now();
  let restore: (() => void) | null = null;
  let arrived: number | null = null;
  let floor: World['zone'] | null = null;
  let turning: number | null = null;
  let walked: number = 0;
  let forward: boolean = true;
  const stop = (): void => {
    window.clearInterval(tick);
    if (turning !== null) window.clearInterval(turning);
    if (arrived === null) restore?.();
    delete document.documentElement.dataset['reach'];
    window.removeEventListener('pagehide', stop);
  };
  const advance = (): void => {
    const debug = window.storm;
    const enter = document.getElementById('title-enter');
    if (performance.now() - started > REACH.timeoutMs) throw new Error('Stilled Reach replay never reached moving gameplay');
    if (floor !== null && debug?.world.zone !== floor) {
      stop();
      return;
    }
    if (debug === undefined || debug.world.time < 1 || debug.world.wake !== null) {
      if (enter instanceof HTMLButtonElement && !enter.disabled && enter.getClientRects().length > 0 && /^(enter|continue)$/i.test(enter.innerText.trim())) enter.click();
      return;
    }
    const { world } = debug;
    if (restore === null) {
      restore = startReach(debug);
      return;
    }
    if (world.zone.id !== REACH.zone) return;
    if (arrived === null) {
      restore();
      floor = world.zone;
      world.player.invulnerable = REACH.invulnerable;
      arrived = world.time;
    }
    if (world.time < arrived + REACH.settle) return;
    if (turning === null) {
      const fork: Fork = reachFork(world);
      Object.assign(world.player.pos, reachLeg(fork, false));
      const walk = (): void => {
        if (window.storm?.world !== world || world.zone !== floor) {
          stop();
          return;
        }
        debug.send({ type: 'move', held: false, dest: reachLeg(fork, forward) });
        forward = !forward;
      };
      walk();
      turning = window.setInterval(walk, REACH.turnMs);
      walked = world.time;
    }
    if (world.time < walked + REACH.warmup || world.player.pos.z >= reachFork(world).cut - 1) return;
    window.clearInterval(tick);
    if (canvas.width !== REACH.width * REACH.ratio || canvas.height !== REACH.height * REACH.ratio) throw new Error(`Unexpected render size ${canvas.width} × ${canvas.height}`);
    document.documentElement.dataset['reach'] = 'moving';
  };
  const tick = window.setInterval((): void => {
    try {
      advance();
    } catch (error: unknown) {
      stop();
      throw error;
    }
  }, REACH.pollMs);
  window.addEventListener('pagehide', stop);
}

if (typeof window !== 'undefined' && import.meta.env.DEV) replay();
