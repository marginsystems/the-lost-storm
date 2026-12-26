import type { ZoneDef } from '../sim/content/types.ts';
import type { AheadPace, ShadersAhead } from './render/shaders-ahead.ts';

export interface AreaPrepDeps {
  readonly ahead: ShadersAhead;
  readonly files: () => Promise<boolean>;
  readonly here: () => ZoneDef;
  readonly view: () => object;
  readonly held: () => boolean;
  readonly warn: (text: string) => void;
}

export type LoadBodies = () => Promise<void>;

export type AreaPrep = (pace: AheadPace, bodies?: LoadBodies) => Promise<boolean>;

type Step = () => Promise<void>;

const noBodies: LoadBodies = (): Promise<void> => Promise.resolve();

async function whileThere(stays: () => boolean, [step, ...later]: readonly Step[]): Promise<boolean> {
  if (!stays()) return false;
  if (step === undefined) return true;
  await step();
  return whileThere(stays, later);
}

export function createAreaPrep({ ahead, files, here, view, held, warn }: AreaPrepDeps): AreaPrep {
  const dress = async (bodies: LoadBodies): Promise<void> => {
    try {
      if (await files()) await bodies();
    } catch (error: unknown) {
      warn(`Loading the bodies of the area ahead failed: ${String(error)}`);
    }
  };
  return async (pace: AheadPace, bodies: LoadBodies = noBodies): Promise<boolean> => {
    const from: ZoneDef = here();
    const seen: object = view();
    const stays = (): boolean => here() === from && view() === seen;
    const raising: Promise<ZoneDef | null> = ahead.nextArea(pace, held);
    const dressed: Promise<void> = dress(bodies);
    const zone: ZoneDef | null = await raising;
    if (zone === null) return false;
    const there: boolean = await whileThere(stays, [
      (): Promise<void> => dressed,
      (): Promise<void> => ahead.standIns(zone, pace),
      (): Promise<void> => ahead.carried(pace),
      (): Promise<void> => ahead.drops(pace),
      (): Promise<void> => ahead.drawn(),
    ]);
    return there && ahead.whole();
  };
}
