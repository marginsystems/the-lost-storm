import type { Entrances, EntranceWrite } from '../hud/entrances.ts';
import type { NameBox } from './arrow-name.ts';

export interface NameSizing {
  box(): NameBox | null;
  renamed(shown: boolean): void;
  measure(): void;
}

export function createNameSizing(read: () => NameBox, entrances: Entrances): NameSizing {
  let box: NameBox | null = null;
  return {
    box: (): NameBox | null => box,
    renamed(shown: boolean): void {
      if (!shown) box = null;
      entrances.add((): EntranceWrite => {
        const found: NameBox = read();
        return (): void => {
          box = found;
        };
      });
    },
    measure(): void {
      box = read();
    },
  };
}
