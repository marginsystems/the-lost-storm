export const HUD_FIT = {
  margin: 12,
  rowMinScale: 0.7,
  barWidth: 456,
  menuKeys: 254,
  menuLabelled: 470,
  nameGap: 6,
  nameCap: 180,
  midHeight: 122,
  stackGap: 10,
  heightShare: 0.36,
  sheetWidth: 720,
  sheetHeight: 540,
  minimapLargest: 188,
  minimapSmallest: 96,
  minimapWidthShare: 0.2,
  minimapHeightShare: 0.3,
  questsWidest: 250,
  questsNarrowest: 150,
  questsShare: 0.3,
  cornerInset: 14,
  cornerAir: 44,
  cornerWidest: 340,
  cornerNarrowest: 280,
} as const;

export type BarLabels = 'names' | 'keys';

export interface HudGauge {
  readonly width: number;
  readonly height: number;
}

export const GLOBE_GAUGE: HudGauge = { width: 170, height: 144 };

export interface BandRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface HudBand {
  readonly life: BandRect;
  readonly mana: BandRect;
  readonly bar: BandRect;
}

export interface HudFit {
  readonly labels: BarLabels;
  readonly stacked: boolean;
  readonly scale: number;
  readonly clusterHeight: number;
  readonly sheets: boolean;
  readonly wide: boolean;
  readonly bandWidth: number;
  readonly midWidth: number;
  readonly minimap: number;
  readonly quests: number;
  readonly corner: number | null;
}

interface Arrangement {
  readonly labels: BarLabels;
  readonly stacked: boolean;
  readonly mid: number;
  readonly width: number;
  readonly height: number;
}

export function labelledRow(nameWidths: readonly number[]): number {
  return nameWidths.reduce((sum: number, width: number): number => sum + Math.min(width, HUD_FIT.nameCap) + HUD_FIT.nameGap, HUD_FIT.menuKeys);
}

function middle(menu: number): number {
  return Math.max(HUD_FIT.barWidth, menu);
}

function arrangements(gauge: HudGauge, menuLabelled: number): readonly Arrangement[] {
  const sides: number = gauge.width * 2;
  const named: number = middle(menuLabelled);
  const keyed: number = middle(HUD_FIT.menuKeys);
  const low: number = Math.max(gauge.height, HUD_FIT.midHeight) + HUD_FIT.margin;
  return [
    { labels: 'names', stacked: false, mid: named, width: sides + named, height: low },
    { labels: 'keys', stacked: false, mid: keyed, width: sides + keyed, height: low },
    { labels: 'keys', stacked: true, mid: keyed, width: Math.max(sides, keyed), height: gauge.height + HUD_FIT.stackGap + HUD_FIT.midHeight + HUD_FIT.margin },
  ];
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

function scaleFor(arrangement: Arrangement, width: number, height: number): number {
  return Math.min(1, (width - HUD_FIT.margin * 2) / arrangement.width, (height * HUD_FIT.heightShare) / arrangement.height);
}

interface Choice {
  readonly arrangement: Arrangement;
  readonly scale: number;
}

function choose(width: number, height: number, gauge: HudGauge, menuLabelled: number): Choice {
  const options: Choice[] = arrangements(gauge, menuLabelled).map((arrangement: Arrangement): Choice => ({ arrangement, scale: Math.min(1, scaleFor(arrangement, width, height)) }));
  const rows: Choice[] = options.filter((option: Choice): boolean => !option.arrangement.stacked);
  const whole: Choice | undefined = rows.find((option: Choice): boolean => option.scale >= 1);
  if (whole !== undefined) return whole;
  const row: Choice | undefined = rows.reduce<Choice | undefined>((best: Choice | undefined, option: Choice): Choice => (best === undefined || option.scale > best.scale ? option : best), undefined);
  if (row !== undefined && row.scale >= HUD_FIT.rowMinScale) return row;
  const best: Choice | undefined = options.reduce<Choice | undefined>((top: Choice | undefined, option: Choice): Choice => (top === undefined || option.scale > top.scale ? option : top), undefined);
  return best ?? { arrangement: { labels: 'names', stacked: false, mid: HUD_FIT.barWidth, width, height }, scale: 1 };
}

export function hudBand(fit: HudFit, width: number, height: number, gauge: HudGauge = GLOBE_GAUGE): HudBand {
  const s: number = fit.scale;
  const gaugeWidth: number = gauge.width * s;
  const gaugeHeight: number = gauge.height * s;
  const ground: number = height - HUD_FIT.margin;
  const left: number = (width - fit.bandWidth) / 2;
  const right: number = left + fit.bandWidth;
  const midWidth: number = fit.midWidth * s;
  const midHeight: number = HUD_FIT.midHeight * s;
  const barBottom: number = fit.stacked ? ground - gaugeHeight - HUD_FIT.stackGap * s : ground;
  return {
    life: { x: left, y: ground - gaugeHeight, w: gaugeWidth, h: gaugeHeight },
    mana: { x: right - gaugeWidth, y: ground - gaugeHeight, w: gaugeWidth, h: gaugeHeight },
    bar: { x: (width - midWidth) / 2, y: barBottom - midHeight, w: midWidth, h: midHeight },
  };
}

function cornerBeside(width: number, bandWidth: number): number | null {
  const free: number = Math.floor((width - bandWidth) / 2) - HUD_FIT.cornerInset - HUD_FIT.cornerAir;
  return free < HUD_FIT.cornerNarrowest ? null : Math.min(HUD_FIT.cornerWidest, free);
}

export function hudFit(width: number, height: number, gauge: HudGauge = GLOBE_GAUGE, menuLabelled: number = HUD_FIT.menuLabelled): HudFit {
  const { arrangement, scale } = choose(width, height, gauge, menuLabelled);
  const rounded: number = Math.floor(scale * 1000) / 1000;
  return {
    labels: arrangement.labels,
    stacked: arrangement.stacked,
    scale: rounded,
    clusterHeight: Math.ceil(arrangement.height * rounded + HUD_FIT.margin),
    sheets: width < HUD_FIT.sheetWidth || height < HUD_FIT.sheetHeight,
    wide: width >= height,
    bandWidth: arrangement.width * rounded,
    midWidth: arrangement.mid,
    minimap: Math.round(clamp(Math.min(width * HUD_FIT.minimapWidthShare, height * HUD_FIT.minimapHeightShare), HUD_FIT.minimapSmallest, HUD_FIT.minimapLargest)),
    quests: Math.round(clamp(width * HUD_FIT.questsShare, HUD_FIT.questsNarrowest, HUD_FIT.questsWidest)),
    corner: cornerBeside(width, arrangement.width * rounded),
  };
}
