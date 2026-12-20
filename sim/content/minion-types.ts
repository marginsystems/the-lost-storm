export const MINION_PILOTS = ['hunt'] as const;
export type MinionPilotKind = (typeof MINION_PILOTS)[number];

export interface MinionLook {
  readonly rig: string | null;
  readonly color: string;
  readonly mix: number;
  readonly opacity: number;
  readonly scale: number;
  readonly strike: string;
}

export interface MinionDef {
  readonly id: string;
  readonly name: string;
  readonly rise: number;
  readonly fade: number;
  readonly speed: number;
  readonly radius: number;
  readonly sight: number;
  readonly leash: number;
  readonly reach: number;
  readonly attack: string;
  readonly attackEvery: number;
  readonly windup: number;
  readonly pilot: MinionPilotKind;
  readonly look: MinionLook;
}

export interface SummonDelivery {
  readonly type: 'summon';
  readonly minion: string;
  readonly count: number;
  readonly lifetime: number;
  readonly spread: number;
  readonly visitCompany?: string;
  readonly companyHome?: string;
  readonly limit: number;
}

export interface FollowUp {
  readonly delay: number;
  readonly share: number;
}
