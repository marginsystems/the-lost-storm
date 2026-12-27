import hudCss from './hud.css?inline';
import globesCss from './globes.css?inline';
import vitalsCss from './vitals.css?inline';
import fpsCss from './fps.css?inline';
import bannersCss from './banners.css?inline';
import panelsCss from './panels.css?inline';
import lessonsCss from './company-lessons.css?inline';
import companyCss from './company.css?inline';
import tipRehearsalCss from './tip-rehearsal.css?inline';
import paintFadesCss from './paint-fades.css?inline';
import paintLineCss from './paint-line.css?inline';
import paintRehearsalCss from './paint-rehearsal.css?inline';
import paintSwatchesCss from './paint-swatches.css?inline';
import itemPlateCss from './item-plate.css?inline';
import itemCardCss from './item-card.css?inline';
import volumeCss from './volume.css?inline';
import dialogueCss from './dialogue.css?inline';
import dialoguePortraitCss from './dialogue-portrait.css?inline';
import questsCss from './quests.css?inline';
import questRoadCss from './quest-road.css?inline';
import bossCss from './boss.css?inline';
import targetLifeCss from './target-life.css?inline';
import bossBlowCss from './boss-blow.css?inline';
import bossPiecesCss from './boss-pieces.css?inline';
import treeCss from './tree.css?inline';
import chartPlacesCss from './chart-places.css?inline';
import chartStormCss from './chart-storm.css?inline';
import chartOverviewCss from './chart-overview.css?inline';
import treeShapeCss from './tree-shape.css?inline';
import treeSpecialtyCss from './tree-specialty.css?inline';
import treeFinderCss from './tree-finder.css?inline';
import treeTakeCss from './tree-take.css?inline';
import treeBeginningCss from './tree-beginning.css?inline';
import treeSuitedCss from './tree-suited.css?inline';
import treeCapstoneCss from './tree-capstone.css?inline';
import treeCardCss from './tree-card.css?inline';
import treePreviewCss from './tree-preview.css?inline';
import chartWatchCss from './chart-watch.css?inline';
import skillTheatreCss from './skill-theatre.css?inline';
import treePhoneCss from './tree-phone.css?inline';
import atlasCss from './atlas.css?inline';
import atlasActsCss from './atlas-acts.css?inline';
import characterCss from './character.css?inline';
import deathCss from './death.css?inline';
import flasksCss from './flasks.css?inline';
import flaskRecoveryCss from './flask-recovery.css?inline';
import tradeCss from './trade.css?inline';
import patronsPanelCss from './patrons-panel.css?inline';
import stashToolsCss from './stash-tools.css?inline';
import stashStoreCss from './stash-store.css?inline';
import tradeMotionCss from './trade-motion.css?inline';
import tradePhoneCss from './trade-phone.css?inline';
import pointedItemsCss from './pointed-items.css?inline';
import gearFocusCss from './gear-focus.css?inline';
import bagCss from './bag.css?inline';
import tryOnCss from './try-on.css?inline';
import bagIdentifyCss from './bag-identify.css?inline';
import forgeRoutesCss from './forge-routes.css?inline';
import runTableCss from './run-table.css?inline';
import descentStartCss from './descent-start.css?inline';
import runTemperCss from './run-temper.css?inline';
import runVowsCss from './run-vows.css?inline';
import descentStatusCss from './descent-status.css?inline';
import descentHoardCss from './descent-hoard.css?inline';
import auctionCss from './auction.css?inline';
import auctionPhoneCss from './auction-phone.css?inline';
import playerTradeCss from './player-trade.css?inline';
import partyCss from './party.css?inline';
import partyCopyCss from './party-copy.css?inline';
import contextCss from './context-notice.css?inline';
import bagFullCss from './bag-full.css?inline';
import cellUnreadCss from './cell-unread.css?inline';
import bagDragCss from './bag-drag.css?inline';
import bagHoldCss from './bag-hold.css?inline';
import systemNoticeCss from './system-notice.css?inline';
import elsewhereCss from './elsewhere-card.css?inline';
import countdownCss from './skill-countdown.css?inline';
import pickerCss from './skill-picker.css?inline';
import pickerPreviewCss from './picker-preview.css?inline';
import skillArtCss from './skill-art.css?inline';
import auraSignCss from './aura-sign.css?inline';
import menuCss from './menu.css?inline';
import menuQuietCss from './menu-quiet.css?inline';
import rewardFlightCss from './reward-flight.css?inline';
import weaponHudCss from './weapon-hud.css?inline';
import clusterCss from './hud-cluster.css?inline';
import combatForgeCss from './combat-forge.css?inline';
import hudArrivalCss from './hud-arrival.css?inline';

const SHEETS: readonly string[] = [
  hudCss,
  globesCss,
  vitalsCss,
  fpsCss,
  bannersCss,
  panelsCss,
  companyCss,
  lessonsCss,
  tipRehearsalCss,
  paintFadesCss,
  paintLineCss,
  paintRehearsalCss,
  paintSwatchesCss,
  itemPlateCss,
  itemCardCss,
  volumeCss,
  dialogueCss,
  dialoguePortraitCss,
  questsCss,
  questRoadCss,
  bossCss,
  targetLifeCss,
  bossBlowCss,
  bossPiecesCss,
  treeCss,
  chartPlacesCss,
  chartStormCss,
  chartOverviewCss,
  treeShapeCss,
  treeSpecialtyCss,
  treeCapstoneCss,
  treeBeginningCss,
  treeSuitedCss,
  treeFinderCss,
  treeTakeCss,
  treeCardCss,
  treePreviewCss,
  chartWatchCss,
  skillTheatreCss,
  treePhoneCss,
  atlasCss,
  atlasActsCss,
  characterCss,
  deathCss,
  flasksCss,
  flaskRecoveryCss,
  tradeCss,
  patronsPanelCss,
  stashToolsCss,
  tradeMotionCss,
  tradePhoneCss,
  stashStoreCss,
  pointedItemsCss,
  gearFocusCss,
  bagCss,
  tryOnCss,
  bagIdentifyCss,
  forgeRoutesCss,
  runTableCss,
  descentStartCss,
  runTemperCss,
  runVowsCss,
  descentStatusCss,
  descentHoardCss,
  auctionCss,
  auctionPhoneCss,
  playerTradeCss,
  partyCss,
  partyCopyCss,
  contextCss,
  bagFullCss,
  cellUnreadCss,
  bagDragCss,
  bagHoldCss,
  systemNoticeCss,
  elsewhereCss,
  countdownCss,
  pickerCss,
  pickerPreviewCss,
  skillArtCss,
  auraSignCss,
  menuCss,
  menuQuietCss,
  rewardFlightCss,
  weaponHudCss,
  clusterCss,
  hudArrivalCss,
  combatForgeCss,
];

export const HUD_STYLES: string = SHEETS.join('\n');
