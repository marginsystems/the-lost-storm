import type { Content } from '../../sim/content/types.ts';
import type { SaveData } from '../../sim/save.ts';
import { shelvedSave } from '../../sim/world/shared-stash.ts';
import type { ItemInstance } from '../../sim/world/types.ts';
import type { CloudStash, WriteResult } from './api.ts';
import { heldStash, sharedStash } from './shared-stash.ts';
import type { DeviceStash, HeldStash, StashOwner, StashRecord } from './shared-stash.ts';

export interface StashSend {
  readonly owner: StashOwner | null;
  readonly base: number | null;
  readonly withGold: boolean;
}

export interface StashLink {
  items(): readonly (ItemInstance | null)[] | null;
  gold(): number | null;
  offline(accountId: string | null): void;
  join(accountId: string, cloud: CloudStash | null, epochNow: number): void;
  withGold(save: SaveData): SaveData;
  withShared(save: SaveData): SaveData;
  outgoing(sending: SaveData): StashSend;
  answered(sent: StashSend, result: WriteResult, sending: SaveData): void;
  rebased(sending: SaveData, cloud: CloudStash, allowed: boolean): boolean;
  abandon(cloud: CloudStash): void;
  keep(save: SaveData): boolean;
  remember(save: SaveData): void;
  release(): void;
}

export interface StashLinkDeps {
  readonly content: Content;
  readonly shared: DeviceStash | undefined;
}

export function createStashLink(deps: StashLinkDeps): StashLink {
  const { content, shared } = deps;
  let sharing: StashOwner | null = null;
  let stash: readonly (ItemInstance | null)[] | null = null;
  let keptStash: readonly (ItemInstance | null)[] | null = null;
  let gold: number | null = null;

  const withGold = (save: SaveData): SaveData => (gold === null ? save : { ...save, gold });

  return {
    items: (): readonly (ItemInstance | null)[] | null => stash,
    gold: (): number | null => gold,
    offline(accountId: string | null): void {
      const held: HeldStash | null = heldStash(shared?.read() ?? null, accountId);
      sharing = held?.owner ?? null;
      stash = held?.items ?? null;
      keptStash = stash;
      gold = held?.gold ?? null;
    },
    join(accountId: string, cloud: CloudStash | null, epochNow: number): void {
      if (shared === undefined || cloud === null) {
        sharing = null;
        stash = null;
        keptStash = null;
        gold = null;
        return;
      }
      const owner: StashOwner = { account: accountId, epoch: epochNow };
      shared.rebase(owner, cloud, null);
      const device: StashRecord | null = shared.read();
      const chosen: StashRecord = sharedStash(device, cloud, owner);
      if (chosen !== device) shared.adopt(chosen);
      sharing = owner;
      stash = chosen.items;
      keptStash = chosen.items;
      gold = chosen.gold;
    },
    withGold,
    withShared(save: SaveData): SaveData {
      const held: SaveData = withGold(save);
      return stash === null || JSON.stringify(stash) === JSON.stringify(save.stash) ? held : shelvedSave(content, held, stash);
    },
    outgoing(sending: SaveData): StashSend {
      const owner: StashOwner | null = sharing;
      const base: number | null = owner === null ? null : (shared?.read()?.revision ?? 0);
      if (owner !== null) shared?.sending(owner, sending.stash, gold === null ? null : sending.gold);
      return { owner, base, withGold: owner !== null && gold !== null };
    },
    answered(sent: StashSend, result: WriteResult, sending: SaveData): void {
      const { owner, base } = sent;
      if (owner !== null && result.kind === 'ok' && result.stashRevision !== null) shared?.agree(owner, result.stashRevision, base, keptStash ?? sending.stash);
      if (owner !== null && result.kind === 'ok') shared?.answered();
    },
    rebased(sending: SaveData, cloud: CloudStash, allowed: boolean): boolean {
      const owner: StashOwner | null = sharing;
      return owner !== null && allowed && shared?.rebase(owner, cloud, sending.stash, gold === null ? null : sending.gold) === true;
    },
    abandon(cloud: CloudStash): void {
      const owner: StashOwner | null = sharing;
      if (owner !== null) shared?.adopt({ items: cloud.items, gold: cloud.gold, account: owner.account, epoch: owner.epoch, revision: cloud.revision });
      if (owner !== null) shared?.answered();
      sharing = null;
    },
    keep(save: SaveData): boolean {
      return sharing === null || shared?.keep(save.stash, gold === null ? null : save.gold) !== false;
    },
    remember(save: SaveData): void {
      if (sharing !== null) keptStash = save.stash;
    },
    release(): void {
      sharing = null;
    },
  };
}
