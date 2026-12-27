import { createBrowserStore } from '../storage.ts';
import { earnMark } from './storm-marks.ts';
import type { ActDef, MonsterDef } from '../../sim/content/types.ts';
import { t } from '../../sim/text/translate.ts';
import type { WorldEvent } from '../../sim/world/types.ts';
import type { ActionId } from '../settings/bindings.ts';
import { armedLine } from './armed-line.ts';
import type { ArmedLine } from './armed-line.ts';
import type { BagFull } from './bag-full.ts';
import type { Banners } from './banners.ts';
import type { BarkStrip } from './bark-strip.ts';
import { plateTitle } from './boss-bar.ts';
import { hoardLostText, hoardText, longestRowText } from './descent-hoard.ts';
import { descentClearSubtitle, descentResult, descentWardenSubtitle } from './descent-status.ts';
import type { DialogueBox } from './dialogue-box.ts';
import type { FlaskBelt } from './flask-belt.ts';
import type { FpsReadout } from './fps.ts';
import type { Globes } from './globes.ts';
import type { Hints } from './hints.ts';
import type { HudApi, HudPanel } from './hud-api.ts';
import type { OverlayManager } from './overlays.ts';
import { pickupLine } from './pickup-notes.ts';
import { lastLevelUp, pointsGained } from './level-points.ts';
import type { ProgressRise } from './progress-rise.ts';
import type { QuestTracker } from './quest-tracker.ts';
import type { SkillBar } from './skill-bar.ts';
import type { Notices, XpBar } from './status.ts';
import type { TailwindMeter } from './tailwind-meter.ts';
import { zoneBannerLine } from './zone-banner-line.ts';

export interface HudEventsDeps {
  readonly api: Pick<HudApi, 'touch' | 'world'>;
  readonly banners: Pick<Banners, 'show' | 'passing'>;
  readonly notices: Pick<Notices, 'show' | 'say'>;
  readonly globes: Pick<Globes, 'flashLife' | 'mendLife'>;
  readonly tailwind: Pick<TailwindMeter, 'spent'>;
  readonly fps: Pick<FpsReadout, 'recordDamage' | 'resetDps'>;
  readonly skillBar: Pick<SkillBar, 'press' | 'learned'>;
  readonly flasks: Pick<FlaskBelt, 'refused'>;
  readonly xp: Pick<XpBar, 'gained'>;
  readonly progress: Pick<ProgressRise, 'xp' | 'level' | 'more'>;
  readonly quests: Pick<QuestTracker, 'handle'>;
  readonly dialogue: Pick<DialogueBox, 'show'>;
  readonly barks: Pick<BarkStrip, 'say' | 'clear'>;
  readonly bagFull: Pick<BagFull, 'show'>;
  readonly hints: Pick<Hints, 'teaches' | 'teachesSkill'>;
  readonly overlays: Pick<OverlayManager, 'send'>;
  readonly now: () => number;
  readonly keyOf: (action: ActionId) => string;
  readonly refreshOpen: (panel: HudPanel) => void;
  readonly acknowledgeBag: () => void;
  readonly closeDialogue: () => void;
  readonly forgetMap: () => void;
}

export interface HudEvents {
  handle(events: readonly WorldEvent[]): void;
}

export function createHudEvents(deps: HudEventsDeps): HudEvents {
  const markStore = createBrowserStore();
  const { api, banners, notices, globes, tailwind, fps, skillBar, flasks, xp, progress, quests, dialogue, barks, bagFull, hints, overlays }: HudEventsDeps = deps;
  return {
    handle(events: readonly WorldEvent[]): void {
      let characterChanged: boolean = false;
      let lifeFlashed: boolean = false;
      let lifeMended: boolean = false;
      let damageDealt: number = 0;
      let risen: boolean = false;
      let more: number = 0;
      const flushDamage = (): void => {
        if (damageDealt > 0) fps.recordDamage(deps.now(), damageDealt);
        damageDealt = 0;
      };
      const rise = (): void => {
        if (more > 0) progress.xp(more);
        risen = false;
        more = 0;
      };
      for (const event of events) {
        switch (event.type) {
          case 'damage':
            if (event.targetId === api.world.player.id) lifeFlashed = true;
            if (event.sourceId === api.world.player.id && event.targetTeam === 'monster') {
              const dealt: number = event.dealt ?? event.amount;
              if (dealt > 0 && Number.isFinite(dealt)) damageDealt += dealt;
            }
            break;
          case 'mend':
            if (event.actorId === api.world.player.id) lifeMended = true;
            break;
          case 'heal':
            if (event.targetId === api.world.player.id) lifeMended = true;
            break;
          case 'tailwind_end':
            if (event.hero === api.world.player.id) tailwind.spent(event.best, event.points, event.xp, event.gold);
            break;
          case 'skill_start':
            if (event.actorId === api.world.player.id) skillBar.press(event.skill.id);
            break;
          case 'surge':
            banners.show(t('Surge {surge}', { surge: event.surge }), null, 'surge');
            break;
          case 'zone_changed':
            flushDamage();
            banners.show(api.world.zone.name, zoneBannerLine(api.world), 'zone');
            overlays.send({ type: 'interrupt', cause: 'zone' });
            deps.forgetMap();
            barks.clear();
            fps.resetDps();
            break;
          case 'checkpoint':
            if (event.hero === api.world.player.id) banners.passing(t('Checkpoint'), null, 'checkpoint');
            break;
          case 'armed': {
            const armed: ArmedLine = armedLine(api.world.content, event.group, event.base, event.where);
            banners.show(armed.title, armed.subtitle, 'checkpoint');
            break;
          }
          case 'dialogue_line':
            if (event.index === 0) overlays.send({ type: 'interrupt', cause: 'dialogue' });
            dialogue.show(event);
            break;
          case 'dialogue_closed':
            deps.closeDialogue();
            break;
          case 'quest_started':
          case 'quest_advanced':
          case 'quest_completed':
            if (event.hero === api.world.player.id) quests.handle(event, api.world);
            break;
          case 'act_ended': {
            if (event.hero !== api.world.player.id) break;
            const act: ActDef | undefined = api.world.content.world.acts.find((candidate: ActDef): boolean => candidate.id === event.act);
            if (act !== undefined) banners.show(t('{act} complete', { act: act.title }), act.end?.line ?? null, 'act');
            break;
          }
          case 'flags_changed':
          case 'triggered':
            break;
          case 'waypoint_unlocked':
            if (event.hero === api.world.player.id) banners.passing(t('Waypoint'), t('Travel from your map'), 'checkpoint');
            break;
          case 'exit_locked':
            notices.say(event.hint);
            break;
          case 'boss_defeated': {
            const def: MonsterDef | undefined = api.world.content.monsters.get(event.monster);
            if (def !== undefined && event.heroes.includes(api.world.player.id)) banners.show(t('{boss} defeated', { boss: def.name }), event.firstFor.includes(api.world.player.id) ? t('First victory') : def.boss === null ? null : plateTitle(def.name, def.boss.title), 'boss');
            break;
          }
          case 'bark':
            barks.say(event.speaker, event.line);
            break;
          case 'scene_lead':
          case 'scene_ward':
          case 'flask_used':
            break;
          case 'skill_unlocked':
            if (event.hero !== api.world.player.id) break;
            if (event.slot !== null) skillBar.learned(event.slot);
            if (hints.teachesSkill(event.skill, event.slot)) break;
            banners.show(api.world.content.skills.get(event.skill)?.name ?? event.skill, event.slot === null ? t('New skill · bar full') : t('New skill'), 'quest');
            break;
          case 'level_up':
            if (event.hero !== api.world.player.id) break;
            if (event === lastLevelUp(events, event.hero)) {
              rise();
              progress.level(event.level, pointsGained(events, event.hero));
            }
            deps.refreshOpen('character');
            break;
          case 'chart_point':
            if (event.hero !== api.world.player.id) break;
            if (lastLevelUp(events, event.hero) === null) progress.more(event.points);
            if (event.source !== 'level' && !hints.teaches('skill_point')) notices.say(api.touch ? t('Open the skill tree from the top bar to choose a place') : t('Open the skill tree with {key} to choose a place', { key: deps.keyOf('tree') }));
            deps.refreshOpen('tree');
            break;
          case 'notice':
            if (event.hero !== undefined && event.hero !== api.world.player.id) break;
            if (event.reason === 'inventory_full') bagFull.show(api.world.service !== null);
            else notices.show(event.reason);
            if (event.reason === 'flask_empty') flasks.refused(api.world.player);
            break;
          case 'xp':
            if (event.hero !== api.world.player.id) break;
            xp.gained(event.reduced);
            if (risen) more += event.amount;
            else progress.xp(event.amount);
            risen = true;
            if (api.world.player.company.some((member): boolean => member.damage > 0)) deps.refreshOpen('inventory');
            break;
          case 'character_changed':
            characterChanged = true;
            break;
          case 'powers_changed':
            if (event.hero === api.world.player.id) characterChanged = true;
            break;
          case 'pickup': {
            if (event.hero !== api.world.player.id) break;
            deps.refreshOpen('inventory');
            const line: string | null = pickupLine(api.world.content, event.ground);
            if (line !== null) {
              notices.say(line);
              deps.acknowledgeBag();
            }
            break;
          }

          case 'moment_ended': {
            const message: string | null = earnMark(markStore, new Date(), event.outcome, event.heroes, api.world.player.id);
            if (message !== null) notices.say(message);
            break;
          }
          case 'glitch_start':
          case 'glitch_end':
          case 'glitch_word':
          case 'unison_look':
          case 'unison_flinch':
          case 'moment_mark':
          case 'moment_strike':
          case 'moment_woke':
          case 'item_found':
          case 'item_identified':
          case 'moment_gone':
          case 'moment_chest':
          case 'chest_opened':
            break;
          case 'cache_opened':
            if (event.note !== undefined) notices.say(event.note);
            break;
          case 'descent_warden':
            banners.show(t('DEPTH WARDEN'), descentWardenSubtitle(api.world, event.depth, event.name), 'surge');
            break;
          case 'run_ended':
            if (event.end === 'cleared') banners.show(descentResult(event.elapsed ?? 0), descentClearSubtitle(api.world, event.depth, event.unlockedDepth, event.marksGained, event.vowOpened), 'level');
            break;
          case 'stair_opened':
            if (event.record && event.row > 1) banners.show(t('NEW RECORD'), longestRowText({ row: event.row, depth: api.world.run.longest?.depth ?? event.depth }), 'level');
            break;
          case 'hoard_won':
            banners.show(t('HOARD WON'), hoardText(event), 'level');
            break;
          case 'hoard_lost':
            notices.say(hoardLostText(event.why));
            break;
          case 'stood_again':
            notices.say(t('Your vow holds. You stand again.'));
            break;
          case 'run_set':
          case 'path_marked':
          case 'skill_impact':
          case 'hazard':
          case 'guarded':
          case 'skill_interrupt':
          case 'channel_end':
          case 'projectile_spawn':
          case 'projectile_end':
          case 'death':
          case 'monster_spawn':
          case 'minion_rise':
          case 'minion_strike':
          case 'minion_fade':
          case 'monster_remove':
          case 'aggro':
          case 'drop':
          case 'area':
          case 'chain':
          case 'beam':
          case 'blink':
          case 'burn':
          case 'soak':
          case 'stun':
          case 'brand':
          case 'tailwind_rise':
          case 'surge_cleared':
          case 'portal':
          case 'player_respawn':
          case 'hero_step':
          case 'wake':
          case 'flash_seam':
          case 'encounter_nearing':
          case 'encounter_shown':
          case 'explored':
          case 'boss_phase':
          case 'revive':
          case 'boss_held':
          case 'count_broken':
          case 'piece_unsealed':
          case 'flask_upgraded':
          case 'flasks_refilled':
          case 'empowered':
            break;
        }
      }
      flushDamage();
      if (lifeFlashed) globes.flashLife();
      if (lifeMended) globes.mendLife();
      rise();
      if (characterChanged) {
        deps.refreshOpen('inventory');
        deps.refreshOpen('character');
        deps.refreshOpen('tree');
      }
    },
  };
}
