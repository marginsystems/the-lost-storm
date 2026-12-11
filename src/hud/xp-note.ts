import type { XpReduction } from '../../sim/content/types.ts';
import { key, t } from '../../sim/text/translate.ts';

const LINES: Readonly<Record<XpReduction['side'], string>> = {
  below: key('Reduced experience: this place is far below your level'),
  above: key('Reduced experience: this place is far above your level'),
};

export function reducedLine(reduced: XpReduction | null): string | null {
  return reduced === null ? null : t(LINES[reduced.side]);
}
