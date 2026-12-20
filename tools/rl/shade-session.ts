import { echoNetFits } from '../../sim/rl/echo-contract.ts';
import { echoBrain } from '../../sim/rl/echo-mind.ts';
import type { Content } from '../../sim/content/types.ts';
import type { ShadeAgent, ShadeArena, ShadeStep, ShadeTally } from '../../sim/rl/shade-arena.ts';
import { createShadeArena, shadeAgents, stepShadeArena } from '../../sim/rl/shade-arena.ts';
import { SHADE_ACTIONS, SHADE_OBS, shadeFingerprint } from '../../sim/rl/shade-contract.ts';
import { shadeBrain } from '../../sim/rl/shade-mind.ts';
import type { ShadeNet } from '../../sim/rl/shade-net.ts';
import { shadeChoice } from '../../sim/rl/shade-net.ts';

export type ShadeRequest =
  | { readonly op: 'hello' }
  | { readonly op: 'reset'; readonly envs: number; readonly seed: number }
  | { readonly op: 'step'; readonly choices: readonly (readonly [number, number, number])[] };

export interface ShadeEpisode extends ShadeTally {
  readonly seed: number;
  readonly outcome: string;
}

export type ShadeAgentRow = readonly [number, number, readonly number[], readonly number[]];

export type ShadeReply =
  | { readonly op: 'hello'; readonly fingerprint: string; readonly obs: number; readonly actions: number }
  | { readonly op: 'agents'; readonly rewards: readonly number[]; readonly done: readonly boolean[]; readonly agents: readonly ShadeAgentRow[]; readonly episodes: readonly ShadeEpisode[] }
  | { readonly op: 'error'; readonly message: string };

export interface ShadeSession {
  readonly content: Content;
  arenas: ShadeArena[];
  seeds: number[];
  nextSeed: number;
}

function whole(raw: unknown, where: string): number {
  if (typeof raw !== 'number' || !Number.isInteger(raw)) throw new Error(`${where} must be a whole number`);
  return raw;
}

function choiceRow(raw: unknown): readonly [number, number, number] {
  if (!Array.isArray(raw) || raw.length !== 3) throw new Error('a choice is [env, minionId, action]');
  const row: readonly unknown[] = raw;
  return [whole(row[0], 'env'), whole(row[1], 'minionId'), whole(row[2], 'action')];
}

export function readShadeRequest(raw: unknown): ShadeRequest {
  if (typeof raw !== 'object' || raw === null) throw new Error('a request must be an object');
  const op: unknown = Reflect.get(raw, 'op');
  switch (op) {
    case 'hello':
      return { op };
    case 'reset':
      return { op, envs: whole(Reflect.get(raw, 'envs'), 'envs'), seed: whole(Reflect.get(raw, 'seed'), 'seed') };
    case 'step': {
      const choices: unknown = Reflect.get(raw, 'choices');
      if (!Array.isArray(choices)) throw new Error('step needs a list of choices');
      return { op, choices: choices.map(choiceRow) };
    }
    default:
      throw new Error(`unknown op ${String(op)}`);
  }
}

export function createShadeSession(content: Content): ShadeSession {
  return { content, arenas: [], seeds: [], nextSeed: 0 };
}

function rows(session: ShadeSession): ShadeAgentRow[] {
  return session.arenas.flatMap((arena: ShadeArena, env: number): ShadeAgentRow[] => shadeAgents(arena).map((agent: ShadeAgent): ShadeAgentRow => [env, agent.minionId, [...agent.obs], [...agent.mask]]));
}

function fresh(session: ShadeSession, env: number): void {
  const seed: number = session.nextSeed;
  session.nextSeed += 1;
  session.arenas[env] = createShadeArena(session.content, seed);
  session.seeds[env] = seed;
}

function reset(session: ShadeSession, envs: number, seed: number): ShadeReply {
  session.arenas = [];
  session.seeds = [];
  session.nextSeed = seed;
  for (let env: number = 0; env < envs; env += 1) fresh(session, env);
  return { op: 'agents', rewards: session.arenas.map((): number => 0), done: session.arenas.map((): boolean => false), agents: rows(session), episodes: [] };
}

function step(session: ShadeSession, picked: readonly (readonly [number, number, number])[]): ShadeReply {
  const choices: Map<number, Map<number, number>> = new Map<number, Map<number, number>>();
  for (const [env, minionId, action] of picked) {
    const own: Map<number, number> = choices.get(env) ?? new Map<number, number>();
    own.set(minionId, action);
    choices.set(env, own);
  }
  const rewards: number[] = [];
  const done: boolean[] = [];
  const episodes: ShadeEpisode[] = [];
  session.arenas.forEach((arena: ShadeArena, env: number): void => {
    const played: ShadeStep = stepShadeArena(arena, choices.get(env) ?? new Map<number, number>());
    rewards.push(played.reward);
    done.push(played.done);
    if (!played.done) return;
    episodes.push({ ...arena.tally, seed: session.seeds[env] ?? -1, outcome: arena.outcome });
    fresh(session, env);
  });
  return { op: 'agents', rewards, done, agents: rows(session), episodes };
}

export function handleShade(session: ShadeSession, request: ShadeRequest): ShadeReply {
  if (request.op === 'hello') return { op: 'hello', fingerprint: shadeFingerprint(), obs: SHADE_OBS, actions: SHADE_ACTIONS };
  if (request.op === 'reset') return reset(session, request.envs, request.seed);
  return step(session, request.choices);
}

export function benchShades(content: Content, seeds: readonly number[], net: ShadeNet | null): ShadeEpisode[] {
  return seeds.map((seed: number): ShadeEpisode => {
    const arena: ShadeArena = createShadeArena(content, seed);
    arena.world.minionBrain = net === null ? null : echoNetFits(net) ? echoBrain(net) : shadeBrain((obs: Float32Array, mask: Uint8Array): number => shadeChoice(net, obs, mask));
    while (arena.outcome === 'running') stepShadeArena(arena, new Map<number, number>());
    return { ...arena.tally, seed, outcome: arena.outcome };
  });
}
