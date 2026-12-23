export type OnTitle = () => boolean;

export interface HeroDropsWork {
  readonly rig: () => string;
  readonly load: (rig: string) => Promise<void>;
  readonly ready: (rig: string, onTitle: OnTitle) => Promise<void>;
}

export interface HeroDrops {
  begin(onTitle: OnTitle): Promise<void>;
  follow(onTitle: OnTitle): Promise<void>;
}

export function createHeroDrops(work: HeroDropsWork): HeroDrops {
  let current: string | null = null;
  let requests: number = 0;
  const prepare = async (onTitle: OnTitle): Promise<void> => {
    const rig: string = work.rig();
    current = rig;
    requests += 1;
    const request: number = requests;
    await work.load(rig);
    if (request === requests) await work.ready(rig, onTitle);
  };
  return {
    begin: prepare,
    async follow(onTitle: OnTitle): Promise<void> {
      if (current !== null && current !== work.rig()) await prepare(onTitle);
    },
  };
}
