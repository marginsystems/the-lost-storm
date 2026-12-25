import { rareGear } from './rare-gear.ts';
import { PATH, powerName } from '../../../sim/world/descent-path.ts';
import { LADDER } from '../../../sim/world/run-state.ts';
import type { BannerPay, DepthLaw, StairDef } from '../../../sim/content/run-table-types.ts';
import type { AffixDef, DropLean, MonsterDef, FamilyDef, ItemBaseDef, ItemSlot, RarityDef, SkillDef, StatId, WeaponGroup, ZoneDef } from '../../../sim/content/types.ts';
import { ITEM_SLOTS } from '../../../sim/content/types.ts';
import { statLabel } from '../../../sim/stat-text.ts';
import { armourReduction } from '../../../sim/stats.ts';
import type { GuideData } from '../data.ts';
import { capPercent, SLOT_NAMES, statAmount, statCap } from '../facts.ts';
import { decimal, esc, link, list, para, percent, section, table } from '../html.ts';
import { familyPieces, leanWeapons, leanZones, legendaryShare, placesFor } from '../legendaries.ts';
import { whereLikely } from './build-page.ts';
import type { PageBody } from '../layout.ts';

const STAT_MEANINGS: Readonly<Record<StatId, string>> = {
  maxLife: 'How much you can take before you fall.',
  maxMana: 'How much you can spend on skills before you wait.',
  lifeRegen: 'Life that comes back every second, in a fight or out of it.',
  manaRegen: 'Mana that comes back every second.',
  damageMin: 'The low end of the damage range. Adds to every hit of every skill.',
  damageMax: 'The high end of the damage range. Adds to every hit of every skill.',
  damagePercent: 'A bonus on all your damage, from every skill.',
  attackSpeed: 'How quickly you swing and shoot. Spells do not cast faster for it.',
  critChance: 'The chance that a hit is a critical strike.',
  critMultiplier: 'How much harder a critical strike lands.',
  moveSpeed: 'How fast you walk.',
  armour: 'Takes a share off every hit you take.',
  goldFind: 'More gold from every pile.',
  stormResist: 'Takes a share off storm hits, after armour.',
  frostResist: 'Takes a share off frost hits, after armour.',
  fireResist: 'Takes a share off fire hits, after armour.',
  shadowResist: 'Takes a share off shadow hits, after armour.',
};

function capNote(data: GuideData, stat: StatId): string {
  if (stat === 'armour') return `Eases off past ${percent(data.content.player.resistance.armourKnee)}, never ${percent(data.content.player.resistance.armourCap)}; ${data.content.player.resistance.armourScale.at} armour is ${percent(armourReduction(data.content.player.resistance.armourScale.at, data.content.player.resistance, 1))} against a level 1 foe`;
  if (stat.endsWith('Resist')) return `Stops at ${percent(data.content.player.resistance.cap)}`;
  const cap: number | null = statCap(data, stat);
  if (cap === null) return '';
  if (stat === 'moveSpeed') return 'Has a top speed';
  return `Stops at ${capPercent(data, stat)}`;
}

function rarityShare(share: number): string {
  return share < 0.01 ? `${decimal(share * 100, 1)}%` : percent(share);
}

function rarityRows(data: GuideData): string[][] {
  const total: number = data.content.rarities.reduce((sum: number, rarity: RarityDef): number => sum + rarity.weight, 0);
  return data.content.rarities.map((rarity: RarityDef): string[] => [
    `<span style="color: ${esc(rarity.color)}">${esc(rarity.name)}</span>`,
    rarityShare(rarity.weight / total),
    rarity.affixMax === 0 ? 'None' : rarity.affixMin === rarity.affixMax ? String(rarity.affixMin) : `${rarity.affixMin} to ${rarity.affixMax}`,
  ]);
}

function familyName(data: GuideData, id: string): string {
  return data.content.families.get(id)?.name ?? '';
}

function redPay(data: GuideData): string {
  const pays: string[] = (data.content.runTable.banners ?? []).map((banner: BannerPay): string => (banner.leaderItems > 0
    ? `${banner.leaderItems} more ${banner.leaderItems === 1 ? 'item' : 'items'} from the Warden and every pack leader for ${esc(powerName(banner.power))}`
    : `${percent(banner.gold)} more gold from every kill for ${esc(powerName(banner.power))}`));
  return `From that banner on you get ${pays.join(', ')}. Each red path also adds ${percent(PATH.gold)} to the victory gold.`;
}

function stairRule(data: GuideData): string[] {
  const stair: StairDef | undefined = data.content.runTable.stair;
  if (stair === undefined) return [];
  return [`Beat the Warden in time and the Long Stair opens at the back of the arena. It leads to another ground you have reached, as many depths down as your pace earned, free and with full life. From the second Warden in a row each one adds to your hoard: ${stair.items} items first, then ${stair.itemsMore} more each time for ${stair.mostSteps} Wardens, and the gold of a victory, more of it each time. Wardens from Depth ${stair.deepFrom} add ${stair.deepTimes} times as much. The hoard holds up to ${stair.mostItems} items. Take the portal home to win it. Fall, run out of time or leave a floor unfinished and it is lost. The Descent Table shows your longest row.`];
}

function lawRows(data: GuideData): string[][] {
  const laws: readonly DepthLaw[] = data.content.runTable.laws ?? [];
  return laws.map((law: DepthLaw): string[] => [`Depth ${law.from}`, esc(law.name), esc(law.text), `${law.leaderItems} more`, `+${percent(law.reward.items)} items, +${percent(law.reward.gold)} gold and experience`]);
}

function legendaryRows(data: GuideData): string[][] {
  return [...data.content.families.values()].flatMap((family: FamilyDef): string[][] =>
    familyPieces(data.content, family.id).map((base: ItemBaseDef): string[] => [esc(familyName(data, family.id)), `<b>${esc(base.name)}</b>`, base.slot === null ? '' : SLOT_NAMES[base.slot], esc(base.power?.text ?? ''), esc(whereLikely(placesFor(data.content, base)))]),
  );
}

function favouredWeapons(data: GuideData, lean: DropLean): string {
  const groups: string[] = leanWeapons(data.content, lean).map((group: WeaponGroup): string => group.needs);
  const slots: string[] = lean.slots.map((slot: ItemSlot): string => `${SLOT_NAMES[slot]} pieces`);
  return esc(list([...groups, ...slots]));
}

function favouredFamilies(data: GuideData, lean: DropLean): string {
  return esc(list(lean.families.map((id: string): string => familyName(data, id))));
}

function levelsOf(data: GuideData, lean: DropLean): string {
  const levels: number[] = leanZones(data.content, lean).map((zone: ZoneDef): number => zone.level);
  const low: number = Math.min(...levels);
  const high: number = Math.max(...levels);
  return low === high ? String(low) : `${low} to ${high}`;
}

function leanRows(data: GuideData): string[][] {
  return data.content.leans.map((lean: DropLean): string[] => [
    esc(`${lean.name.charAt(0).toUpperCase()}${lean.name.slice(1)}`),
    levelsOf(data, lean),
    lean.share > 1 ? favouredWeapons(data, lean) : '',
    lean.share > 1 ? favouredFamilies(data, lean) : '',
    lean.legendary > 1 ? `×${decimal(lean.legendary, 0)} legendaries` : '',
  ]);
}

function bossLine(data: GuideData): string {
  const court: DropLean | undefined = data.content.leans.find((lean: DropLean): boolean => lean.legendary > 1);
  if (court === undefined) return '';
  const floorId: string | undefined = [...data.content.monsters.values()].find((monster: MonsterDef): boolean => monster.boss !== null)?.boss?.drop.floor;
  const floor: RarityDef | undefined = data.content.rarities.find((rarity: RarityDef): boolean => rarity.id === floorId);
  const floorName: string = floor?.name.toLowerCase() ?? 'rare';
  return `In ${esc(court.name)} every legendary is ${decimal(court.legendary, 0)} times as likely as anywhere else. A boss always drops ${esc(floorName)} items or better, and there ${percent(legendaryShare(data.content, court, floor?.id ?? null))} of them are legendary, against ${percent(legendaryShare(data.content, null, floor?.id ?? null))} elsewhere.`;
}

function shareWord(data: GuideData): string {
  const shares: number[] = [...new Set(data.content.leans.filter((lean: DropLean): boolean => lean.share > 1).map((lean: DropLean): number => lean.share))];
  return shares.length === 1 ? `${decimal(shares[0] ?? 1, 1)} times` : 'several times';
}

function affixRows(data: GuideData): string[][] {
  return [...data.content.affixes.values()].map((affix: AffixDef): string[] => [
    esc(affix.label),
    esc(affix.op === 'percent' ? `more ${statLabel(affix.stat)}` : statLabel(affix.stat)),
    `+${statAmount(affix.stat, affix.op, affix.min)} to ${statAmount(affix.stat, affix.op, affix.max)}`,
    esc(list(affix.slots.map((slot: ItemSlot): string => SLOT_NAMES[slot]))),
  ]);
}

function statsInPlay(data: GuideData): StatId[] {
  const seen: Set<StatId> = new Set<StatId>();
  for (const affix of data.content.affixes.values()) seen.add(affix.stat);
  for (const base of data.content.itemBases.values()) for (const mod of base.implicit) seen.add(mod.stat);
  return [...seen];
}

function weaponRows(data: GuideData): string[][] {
  return [...data.content.itemBases.values()]
    .filter((base: ItemBaseDef): boolean => base.slot === 'weapon' && base.dropWeight > 0 && base.power === null)
    .toSorted((a: ItemBaseDef, b: ItemBaseDef): number => a.minLevel - b.minLevel)
    .map((base: ItemBaseDef): string[] => {
      const low: number = base.implicit.find((mod): boolean => mod.stat === 'damageMin')?.value ?? 0;
      const high: number = base.implicit.find((mod): boolean => mod.stat === 'damageMax')?.value ?? 0;
      const speed: number = base.implicit.find((mod): boolean => mod.stat === 'attackSpeed')?.value ?? 0;
      const changes: string = base.variants.map((variant): string => data.content.skills.get(variant.becomes)?.name ?? '').filter((name: string): boolean => name.length > 0).join(', ');
      return [esc(base.name), String(base.minLevel), `${low} to ${high}`, speed === 0 ? '' : `${speed > 0 ? '+' : '−'}${percent(Math.abs(speed))}`, changes.length === 0 ? '' : `Cleave becomes ${esc(changes)}`];
    });
}

function wholeAt(data: GuideData, families: readonly FamilyDef[]): string {
  const partial: string[] = families.flatMap((family: FamilyDef): string[] => {
    const pieces: number = familyPieces(data.content, family.id).length;
    return family.complete === null || family.complete >= pieces ? [] : [`${family.name} is whole with any ${family.complete} of its ${pieces} pieces`];
  });
  return partial.length === 0 ? '' : ` ${esc(list(partial))}, so two families can be worn in full together.`;
}

function powered(data: GuideData): RarityDef | undefined {
  return data.content.rarities.find((rarity: RarityDef): boolean => rarity.powers);
}

export function itemsPage(data: GuideData): PageBody {
  const legendary: RarityDef | undefined = powered(data);
  const families: readonly FamilyDef[] = [...data.content.families.values()];
  const growth: string = percent(data.content.itemScaling.implicitPerLevel);
  const ratioCap: string = decimal(data.content.itemScaling.implicitRatioMax, 1);
  const quarrel: SkillDef | undefined = data.content.skills.get('quarrel');
  return {
    kicker: 'Guide',
    title: 'Items',
    lede: 'What you can wear, how rare things are, and what every line on an item does for you.',
    description: 'Items in The Lost Storm: slots, rarities and drop odds, every affix and weapon, the legendaries by family, where each kind drops most, and what each stat does.',
    body: [
      para(link('#rare-gear', 'Endgame rare gear and roll ranges by slot')),
      section(
        'slots',
        'What you wear',
        para(
          `You have ${ITEM_SLOTS.length} slots: ${esc(list(ITEM_SLOTS.map((slot: ItemSlot): string => SLOT_NAMES[slot])))}. Your weapon sets your damage range, and every skill you use starts from it, so it is the slot that matters most. Everything else adds life, armour, speed and the rest.`,
          `Item level sets the strength of a drop. Non-legendary armour and new rare weapons and charms use a shared curve for each slot, unless a weapon's own base hits harder at that level: then the new rare keeps its base stats. Common, magic and older rare weapons and charms keep their original base stats. Their flat bonuses gain ${growth} of the level 1 value per extra level. Their percentage bonuses scale up to ${ratioCap} times the level 1 value. Legendary items keep their own bonuses and powers. Random rolls have separate ranges by level.`,
        ),
      ),
      section(
        'compare',
        'Should you swap?',
        para(
          'In your pack, tap Balanced to switch to Damage or Survival. Tap Best skill to cycle through the attacks on your bar. Keep Balanced to spot trade-offs. On the skill tree, tap Suggestions to cycle through up to three reachable upgrades for your priority. Check the changes on each card before you spend a point.',
          'New magic items have smaller rolls. Existing rolled lines keep their values. All non-legendary armour, including pieces you already own, now shares built-in stats by slot and level. Rares can roll full strength and legendary powers can change how a skill works.',
          'Start with the skill you use most. The comparison estimates your strongest sustained attack and how long you can stand up to nearby threats. A piece marked Worse can still make you hit harder. Read the damage and toughness changes separately, then check any family power you would lose.',
          'Critical chance decides how often you crit. Critical damage decides how hard those hits land. At 20% chance, raising a critical hit from 150% to 200% raises the average damage of a 100-point attack from 110 to 120. That is about 9% more damage overall.',
          'On new rares, look for Quick or Swift on gloves or a charm and Fleet on boots. The item line shows the bonus you gain or lose. The verdict shows how much your total attack speed changes after the cap. Damage estimates include attack timing, critical hits and mana over ten seconds. If a single hit kills you, check life and the resistance for that hit before trading them for speed. Keep a good rare when its rolls suit your build.',
        ),
      ),
      rareGear(data),
      section(
        'descent',
        'Your first Descent',
        para(
          `At level ${data.content.runTable.minLevel}, visit the Descent Table in the Hideout. Choose Start Descent for a free generated floor. Walk through blue banners for safety or red for another Warden power. ${redPay(data)} The first crossing locks your choice. Fill the bar by fighting packs, then enter the lamp-lit arena. Beat the Warden and collect your drops, then take the portal home or the Long Stair down. Help replays the walkthrough. Customize offers familiar grounds and optional conditions.`,
          `Beat the Warden in under ${LADDER.fast / 60}, ${LADDER.quick / 60}, ${LADDER.steady / 60} or ${LADDER.limit / 60} minutes to advance up to ${LADDER.maxSkip}, ${LADDER.quickSkip}, ${LADDER.steadySkip} or 1 depths from the one you entered. Each death costs ${LADDER.death} seconds. Time in town counts. In overtime you can still finish and keep your loot, but you cannot advance.`,
          'If you saved inside a Descent before timers arrived, your first resume starts with a full clock. Your time after resuming decides how far you advance. Later saves keep the time you have used.',
          `The ladder ends at Depth ${data.content.runTable.depths.max}. Beyond Depth ${LADDER.initial}, monster life and damage compound even once monster level reaches ${LADDER.levelCap}. Your character level cap stays at ${data.content.player.xp.maxLevel}.`,
          'Every ten depths from Depth 10 a new law holds for the whole floor. It changes how the monsters fight and pays for it: the Warden and every pack leader drop more items, and every kill pays more. The table names the law before you set out, so pick the depth whose law suits your build.',
          ...stairRule(data),
          'Your first clear earns two Storm Marks, one for the clear and one for your best depth. Spend them on Edge for damage and critical chance, Ward for life and resistances, Pace for attack and movement speed, or Fortune for gold and recovery.',
          'Change one thing on the next attempt. Push deeper if you finished comfortably. If you struggled, repeat the same depth with one gear change. To hunt a particular legendary, check its family and the areas that favour it below.',
        ) + table({ head: ['From', 'Law', 'What it does', 'Items from each leader', 'Every kill pays'], rows: lawRows(data), className: 'wide' }),
      ),
      section(
        'clockforge',
        'Clockforge hunts',
        para(
          `After defeating the First Author and reaching level ${data.content.runTable.minLevel}, return to the Descent Table. Open Customize. Pick a hunt to keep compatible conditions or pin Clockforge on a ground you know. Check the slot and the price before setting out.`,
          `When the Warden arrives, watch for beams from the clocks. Step out of the warning lines. Break a clock to stop its attacks, or leave it standing for more gold. More clocks can appear from Depth IV and VII. From Depth ${LADDER.initial} onward, face The Last Hour.`,
          `Defeat the Warden and pick up your rare. Keep every clock standing to guarantee the highlighted stat. Every ${data.content.runTable.forge.guarantee} hunts, you get that stat even if you broke the clocks. The value still rolls. Check the next target before repeating a ground.`,
        ),
      ),
      section(
        'weapons',
        'Weapons',
        [
          para(`These original base values apply to common, magic and legacy rare weapons. A new rare uses the shared weapon stats above unless its own base hits harder at its level. ${quarrel === undefined ? '' : `A crossbow turns Cleave into ${esc(quarrel.name)}, a shot.`} The damage below is for a level 1 item; it grows with the item's level.`),
          table({ head: ['Weapon', 'From level', 'Damage', 'Attack speed', 'Changes'], rows: weaponRows(data), className: 'wide' }),
        ].join('\n'),
      ),
      section(
        'rarity',
        'Rarity',
        [
          para('Most of what drops is common. Magic and rare items carry extra rolled lines on top of what every item of their kind has. Magic and rare packs drop more, and a rare leader always drops something at least magic.'),
          table({ head: ['Rarity', 'Share of drops', 'Rolled lines'], rows: rarityRows(data) }),
        ].join('\n'),
      ),
      section(
        'legendary',
        'Legendaries',
        [
          para(
            `A ${esc(legendary?.name.toLowerCase() ?? 'legendary')} item is one of a handful of named pieces, each with a power no other item has. You can wear ${legendary?.wornLimit ?? 0} at once at most. They come in ${families.length} families, ${esc(list(families.map((family: FamilyDef): string => family.name)))}, whose powers work together.${wholeAt(data, families)}`,
          ),
          table({ head: ['Family', 'Item', 'Slot', 'Power', 'Most likely in'], rows: legendaryRows(data), className: 'wide' }),
          para(`Each ${link('/guide/builds/', 'build page')} lists the legendaries made for it, what each changes, and which to chase first.`),
        ].join('\n'),
      ),
      section(
        'where',
        'Where things drop',
        [
          para(
            `Every area drops every item. Some areas lean toward certain kinds: there, each favoured kind of weapon drops about ${shareWord(data)} as often as it does elsewhere, measured against the other kinds, and a legendary from a favoured family gets the same lift. No area drops more items for it, and none drops rarer ones, except where the table says so.`,
            bossLine(data),
          ),
          table({ head: ['Area', 'Monster levels', 'Favours', 'Legendaries favoured', 'Rarer drops'], rows: leanRows(data), className: 'wide' }),
        ].join('\n'),
      ),
      section(
        'affixes',
        'Rolled lines',
        [
          para('This reference lists the original lines for magic and legendary gear. Values are shown before level and rarity scaling. See the rare tables above for yellow gear. No item rolls the same stat twice.'),
          table({ head: ['Line', 'Gives', 'Base range', 'Can appear on'], rows: affixRows(data), className: 'wide' }),
        ].join('\n'),
      ),
      section(
        'stats',
        'What each stat does',
        [
          table({ head: ['Stat', 'What it does', 'Limit'], rows: statsInPlay(data).map((stat: StatId): string[] => [esc(statLabel(stat)), esc(STAT_MEANINGS[stat]), esc(capNote(data, stat))]) }),
          para(`How damage, armour and resistances work together is on the ${link('/guide/combat/', 'combat')} page.`),
        ].join('\n'),
      ),
    ].join('\n'),
  };
}
