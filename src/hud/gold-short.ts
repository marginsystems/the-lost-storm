import { tn } from '../../sim/text/translate.ts';

export function goldShortText(price: number, gold: number): string {
  return tn('{count} gold short', '{count} gold short', Math.max(0, price - gold));
}

export function isShort(price: number, gold: number): boolean {
  return price > gold;
}
