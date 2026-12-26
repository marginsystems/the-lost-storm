export const GPU_TIMER = {
  extension: 'EXT_disjoint_timer_query_webgl2',
  nanosecondsInMs: 1_000_000,
} as const;

export interface TimerContext {
  readonly QUERY_RESULT: number;
  readonly QUERY_RESULT_AVAILABLE: number;
  isContextLost(): boolean;
  getExtension(name: string): unknown;
  getParameter(name: number): unknown;
  createQuery(): WebGLQuery | null;
  deleteQuery(query: WebGLQuery | null): void;
  beginQuery(target: number, query: WebGLQuery): void;
  endQuery(target: number): void;
  getQueryParameter(query: WebGLQuery, name: number): unknown;
}

export interface GpuTimer {
  begin(): void;
  end(): void;
  take(): number | null;
}

interface TimerNames {
  readonly elapsed: number;
  readonly disjoint: number;
}

type Timing = { readonly kind: 'idle' } | { readonly kind: 'open' | 'waiting'; readonly query: WebGLQuery };

const IDLE: Timing = { kind: 'idle' };

function timerNames(context: TimerContext): TimerNames | null {
  const extension: unknown = context.getExtension(GPU_TIMER.extension);
  if (typeof extension !== 'object' || extension === null) return null;
  const elapsed: unknown = Reflect.get(extension, 'TIME_ELAPSED_EXT');
  const disjoint: unknown = Reflect.get(extension, 'GPU_DISJOINT_EXT');
  return typeof elapsed === 'number' && typeof disjoint === 'number' ? { elapsed, disjoint } : null;
}

export function createGpuTimer(context: TimerContext | null): GpuTimer {
  let names: TimerNames | null | undefined = context === null ? null : undefined;
  let timing: Timing = IDLE;
  return {
    begin(): void {
      if (context === null || timing.kind === 'waiting' || context.isContextLost()) return;
      if (names === undefined) names = timerNames(context);
      if (names === null) return;
      if (timing.kind === 'open') {
        context.endQuery(names.elapsed);
        context.deleteQuery(timing.query);
        timing = IDLE;
      }
      const query: WebGLQuery | null = context.createQuery();
      if (query === null) return;
      context.beginQuery(names.elapsed, query);
      timing = { kind: 'open', query };
    },
    end(): void {
      if (context === null || names === null || names === undefined || timing.kind !== 'open') return;
      context.endQuery(names.elapsed);
      timing = { kind: 'waiting', query: timing.query };
    },
    take(): number | null {
      if (context === null || names === null || names === undefined || timing.kind !== 'waiting') return null;
      if (context.isContextLost()) {
        timing = IDLE;
        return null;
      }
      const { query } = timing;
      if (context.getQueryParameter(query, context.QUERY_RESULT_AVAILABLE) !== true) return null;
      const broken: boolean = context.getParameter(names.disjoint) === true;
      const spent: unknown = context.getQueryParameter(query, context.QUERY_RESULT);
      context.deleteQuery(query);
      timing = IDLE;
      return broken || typeof spent !== 'number' || spent <= 0 ? null : spent / GPU_TIMER.nanosecondsInMs;
    },
  };
}
