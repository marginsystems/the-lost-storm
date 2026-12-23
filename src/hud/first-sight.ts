export const FIRST_SIGHT = {
  hudClass: 'first-sight',
  waitSeconds: 12,
} as const;

export interface FirstSight {
  step(places: number, naming: boolean, dt: number): boolean;
}

type Sight = 'known' | 'waiting' | 'named';

export function createFirstSight(places: number): FirstSight {
  let known: number = places;
  let sight: Sight = 'known';
  let waited: number = 0;
  return {
    step(now: number, naming: boolean, dt: number): boolean {
      if (now > known) {
        sight = 'waiting';
        waited = 0;
      }
      known = now;
      if (sight === 'waiting') {
        waited += dt;
        if (naming) sight = 'named';
        else if (waited > FIRST_SIGHT.waitSeconds) sight = 'known';
      } else if (sight === 'named' && !naming) {
        sight = 'known';
      }
      return sight !== 'known';
    },
  };
}
