import type { PointedItems } from './pointed-items.ts';
import type { ItemShown } from './item-finder.ts';
import type { PlaceAdvice } from './tree-search.ts';
import type { PatronRoll } from './patron-roll.ts';
import type { PartyCopy } from '../copy/copy-flow.ts';
import type { PartyFlow } from '../party/party-flow.ts';
import type { TeleportFlow } from '../party/teleport-flow.ts';
import type { PlayerTrade } from '../player-trade/trade-flow.ts';
import type { FrameTargets } from '../../sim/world/objective.ts';
import type { UiAction } from '../../sim/content/audio.ts';
import type { SupporterTier } from '../../sim/content/supporter.ts';
import type { ZoneDef } from '../../sim/content/types.ts';
import type { Command, ItemInstance, World, WorldEvent } from '../../sim/world/types.ts';
import type { AuctionFlow } from '../auction/auction-flow.ts';
import type { AudioControls } from '../audio/settings.ts';
import type { SettingsSection } from '../settings/settings.ts';
import type { SettingsStore } from '../settings/store.ts';
import type { VoicePlayer } from '../voice.ts';
import type { FrameView } from './frame-meter.ts';
import type { OverlayManager } from './overlays.ts';
import type { SocialPanel, SocialPanelDeps } from '../social/social-panel.ts';
import type { FrameTicks, RehearsalTally } from './paint-rehearsal.ts';

export type HudPanel = 'inventory' | 'character' | 'tree' | 'map';

export interface HudApi {
  readonly world: World;
  send(command: Command): void;
  readonly audio: AudioControls;
  readonly settings: SettingsStore;
  openSettings(section: SettingsSection): void;
  readonly feedback: (() => void) | null;
  playUi(action: UiAction): void;
  playCoins(gained: boolean): void;
  itemImage(item: ItemInstance): string | null;
  unverified(item: ItemInstance): boolean;
  readonly voice: VoicePlayer;
  readonly touch: boolean;
  readBook(item: ItemInstance): void;
  qualityTier(): string;
  readonly overlays: OverlayManager;
  readonly auction: AuctionFlow | null;
  readonly patrons?: PatronRoll | null;
  readonly supporterTier?: () => SupporterTier | null;
  readonly pointed?: PointedItems;
  readonly linkItem?: (item: ItemInstance) => boolean;
  readonly prepareTravel?: (zone: ZoneDef) => void;
}

export interface Hud {
  readonly targets: FrameTargets;
  update(dt: number, view: FrameView): void;
  readInput(source: () => string): void;
  refreshItems(): void;
  rereadCharacter(): void;
  warm(): void;
  rehearse(): void;
  rehearsePaint(ticks: FrameTicks, tally?: RehearsalTally): Promise<void>;
  coversScene(): boolean;
  hidesHero(): boolean;
  handleEvents(events: readonly WorldEvent[]): void;
  isPointerOverUi(): boolean;
  togglePanel(panel: HudPanel): void;
  showPlaces(advice: PlaceAdvice): void;
  showItem(uid: number): ItemShown;
  closePanels(): boolean;
  requestMap(wanted: boolean): void;
  showKeyMoveLine(): void;
  showGroundItem(item: ItemInstance, x: number, y: number): void;
  moveGroundItem(x: number, y: number): void;
  hideGroundItem(): void;
  showLinkedItem(item: ItemInstance, x: number, y: number): void;
  moveLinkedItem(x: number, y: number): void;
  hideLinkedItem(): void;
  attachPlayerTrade(flow: PlayerTrade): void;
  attachParty(flow: PartyFlow, copy: PartyCopy | null, teleport?: Pick<TeleportFlow, 'available' | 'ask'> | null): void;
  attachSocial(deps: Omit<SocialPanelDeps, 'isToggleKey'>): SocialPanel;
  track(element: HTMLElement): void;
}
