import type { BannerPay, BannerWage } from '../content/run-table-types.ts';
import type { Content, ZoneDef } from '../content/types.ts';
import { pathPowers } from './descent-path.ts';
import type { RunSetup } from './run-types.ts';

const NO_WAGE: BannerWage = { gold: 0, leaderItems: 0 };

export function bannerPay(content: Content, power: string): BannerWage {
  return content.runTable.banners?.find((banner: BannerPay): boolean => banner.power === power) ?? NO_WAGE;
}

export function bannersPaid(content: Content, zone: ZoneDef, setup: RunSetup | null): BannerWage {
  if (setup === null) return NO_WAGE;
  return pathPowers(zone, setup).reduce((total: BannerWage, power: string): BannerWage => {
    const pay: BannerWage = bannerPay(content, power);
    return { gold: total.gold + pay.gold, leaderItems: total.leaderItems + pay.leaderItems };
  }, NO_WAGE);
}
