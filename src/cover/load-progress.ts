export type PartWeights<Part extends string> = Readonly<Record<Part, number>>;
export type Report = (done: number, total: number) => void;

export interface LoadProgress<Part extends string> {
  readonly share: number;
  begin(carried?: readonly Part[]): void;
  report(part: Part, done: number, total: number): void;
  reporter(part: Part): Report;
  follow(show: (share: number) => void): void;
}

interface PartState {
  readonly weight: number;
  done: number;
  before: number;
  load: number;
}

export const ARRIVAL_LOAD = { world: 0.64, interface: 0.22, finish: 0.14 } as const;
export const ZONE_LOAD = { ground: 0.3, world: 0.7 } as const;

export type ArrivalPart = keyof typeof ARRIVAL_LOAD;
export type ZonePart = keyof typeof ZONE_LOAD;

function shareOf(done: number, total: number): number {
  return total <= 0 ? 1 : Math.min(1, Math.max(0, done / total));
}

export function createLoadProgress<Part extends string>(weights: PartWeights<Part>): LoadProgress<Part> {
  const parts: Map<string, PartState> = new Map<string, PartState>(Object.entries<number>(weights).map(([name, weight]: [string, number]): [string, PartState] => [name, { weight, done: 0, before: 0, load: 0 }]));
  let best: number = 0;
  let show: ((share: number) => void) | null = null;

  const measured = (): number => {
    let done: number = 0;
    let left: number = 0;
    for (const part of parts.values()) {
      const ahead: number = 1 - part.before;
      left += part.weight * ahead;
      done += part.weight * (part.done - part.before);
    }
    return shareOf(done, left);
  };

  const update = (): void => {
    const now: number = measured();
    if (now <= best) return;
    best = now;
    show?.(best);
  };

  const report = (name: Part, done: number, total: number): void => {
    const part: PartState | undefined = parts.get(name);
    if (part === undefined) return;
    part.done = Math.max(part.done, shareOf(done, total));
    update();
  };

  return {
    get share(): number {
      return best;
    },
    begin(carried: readonly Part[] = []): void {
      const kept: ReadonlySet<string> = new Set<string>(carried);
      for (const [name, part] of parts) {
        if (!kept.has(name)) {
          part.done = 0;
          part.load += 1;
        }
        part.before = part.done;
      }
      best = measured();
      show?.(best);
    },
    report,
    reporter(name: Part): Report {
      const load: number | undefined = parts.get(name)?.load;
      return (done: number, total: number): void => {
        if (parts.get(name)?.load === load) report(name, done, total);
      };
    },
    follow(next: (share: number) => void): void {
      show = next;
      show(best);
    },
  };
}
