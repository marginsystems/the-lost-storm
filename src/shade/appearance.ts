import { COMPANY_CAST } from '../../sim/echo-lines.ts';
import type { MinionState } from '../../sim/world/minion-types.ts';

export const ECHO_LOOKS = [
  { color: '#ff874d', stature: 1.04 },
  { color: '#45e6cc', stature: 0.86 },
  { color: '#d792ff', stature: 0.96 },
  { color: '#70aaff', stature: 1.12 },
] as const;

export function echoLook(fighter: Pick<MinionState, 'companyHome' | 'member'>): (typeof ECHO_LOOKS)[number] | undefined {
  return fighter.companyHome === undefined || COMPANY_CAST[fighter.member] === undefined ? undefined : ECHO_LOOKS[fighter.member];
}
