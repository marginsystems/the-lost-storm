import type { Display } from './display.ts';
import { readDisplay } from './display.ts';
import { t, tn } from '../../sim/text/translate.ts';
import { readLootFilter } from '../../sim/loot-filter.ts';
import type { LootFilter } from '../../sim/loot-filter.ts';
import type { ActionDef, Movement, Overrides } from './bindings.ts';
import { DEFAULT_MOVEMENT, MOVEMENTS, sanitizeOverrides } from './bindings.ts';

export const QUALITIES = ['low', 'medium', 'high'] as const;
export type Quality = (typeof QUALITIES)[number];

export const SETTINGS_SECTIONS = ['graphics', 'sound', 'controls', 'loot', 'privacy'] as const;
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

export type MistQuality = 'light' | 'full';

export type BodyDetail = 'lean' | 'full';

export type BodyDraws = 'pieces' | 'joined';

export type Reflections = 'clouds' | 'world';

export interface GraphicsPreset {
  readonly pixelRatioCap: number;
  readonly samples: number;
  readonly shadows: boolean;
  readonly shadowSize: number;
  readonly bloom: boolean;
  readonly lights: number;
  readonly effectsDensity: number;
  readonly mist: MistQuality;
  readonly bystanders: BodyDetail;
  readonly bodies: BodyDraws;
  readonly reflections: Reflections;
}

export const PRESETS: Readonly<Record<Quality, GraphicsPreset>> = {
  low: { pixelRatioCap: 1, samples: 0, shadows: false, shadowSize: 1024, bloom: false, lights: 2, effectsDensity: 0.35, mist: 'light', bystanders: 'lean', bodies: 'joined', reflections: 'clouds' },
  medium: { pixelRatioCap: 1.25, samples: 0, shadows: true, shadowSize: 1024, bloom: true, lights: 4, effectsDensity: 0.7, mist: 'full', bystanders: 'lean', bodies: 'pieces', reflections: 'clouds' },
  high: { pixelRatioCap: 1.5, samples: 4, shadows: true, shadowSize: 2048, bloom: true, lights: 6, effectsDensity: 1, mist: 'full', bystanders: 'full', bodies: 'pieces', reflections: 'world' },
};

export interface GraphicsSettings {
  readonly display?: Display;
  readonly quality: Quality;
  readonly showFps: boolean;
  readonly lensWater: boolean;
  readonly streakEffects: boolean;
}

export const HELD_SKILLS = ['hold', 'toggle'] as const;

export type HeldSkills = (typeof HELD_SKILLS)[number];

export interface Settings {
  readonly loot: LootFilter;
  readonly graphics: GraphicsSettings;
  readonly controls: Overrides;
  readonly movement: Movement;
  readonly heldSkills: HeldSkills;
}

export const SETTINGS_KEY: string = 'the-lost-storm.settings.v1';

export const DEFAULT_GRAPHICS: GraphicsSettings = { quality: 'high', showFps: false, lensWater: true, streakEffects: true };
export const DEFAULT_HELD_SKILLS: HeldSkills = 'hold';
export const DEFAULT_SETTINGS: Settings = { loot: {}, graphics: DEFAULT_GRAPHICS, controls: {}, movement: DEFAULT_MOVEMENT, heldSkills: DEFAULT_HELD_SKILLS };

const LOW_GPUS: readonly RegExp[] = [
  /swiftshader|microsoft basic render|llvmpipe|software rasterizer/i,
  /intel(?:\(r\))?\s+(?:u?hd\s+graphics|iris)/i,
  /radeon\s*(?:\(tm\)\s*)?(?:r[2-7]|(?:rx\s+)?vega\s+\d+)\s+graphics\b/i,
  /geforce\s+(?:gt\s+)?[2-9]\d\dm?x?\b/i,
];
const MEDIUM_GPUS: readonly RegExp[] = [
  /intel(?:\(r\))?\s+graphics\b/i,
  /radeon\s*(?:\(tm\)\s*)?(?:graphics\b|\d{3}m\b|(?:rx\s+)?5[2-5]0x?\b)/i,
  /geforce\s+(?:gt\s+1\d{3}|mx\s?\d{3})\b/i,
];

export function defaultGraphicsForGpu(renderer: string | null): GraphicsSettings {
  if (renderer === null) return DEFAULT_GRAPHICS;
  const named = (list: readonly RegExp[]): boolean => list.some((name: RegExp): boolean => name.test(renderer));
  if (named(LOW_GPUS)) return { ...DEFAULT_GRAPHICS, quality: 'low', lensWater: false };
  if (named(MEDIUM_GPUS)) return { ...DEFAULT_GRAPHICS, quality: 'medium', lensWater: false };
  return DEFAULT_GRAPHICS;
}

export function hasStoredGraphics(text: string | null): boolean {
  const graphics: unknown = fieldOf(parsedOf(text), 'graphics');
  return typeof graphics === 'object' && graphics !== null && !Array.isArray(graphics);
}

function fieldOf(source: unknown, key: string): unknown {
  if (typeof source !== 'object' || source === null || Array.isArray(source)) return undefined;
  return Object.entries(source).find(([name]: [string, unknown]): boolean => name === key)?.[1];
}

function qualityOf(value: unknown): Quality {
  return QUALITIES.find((quality: Quality): boolean => quality === value) ?? DEFAULT_GRAPHICS.quality;
}

function heldSkillsOf(value: unknown): HeldSkills {
  return HELD_SKILLS.find((mode: HeldSkills): boolean => mode === value) ?? DEFAULT_HELD_SKILLS;
}

function overridesOf(value: unknown): Overrides {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {};
  const found: Record<string, readonly string[]> = {};
  for (const [action, list] of Object.entries(value)) {
    if (!Array.isArray(list)) continue;
    const codes: unknown[] = list;
    if (codes.every((code: unknown): code is string => typeof code === 'string')) found[action] = codes.filter((code: unknown): code is string => typeof code === 'string');
  }
  return found;
}

function parsedOf(text: string | null): unknown {
  if (text === null) return undefined;
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed;
  } catch {
    return undefined;
  }
}

function movementOf(value: unknown): Movement {
  return MOVEMENTS.find((movement: Movement): boolean => movement === value) ?? DEFAULT_MOVEMENT;
}

export function readMovement(text: string | null): Movement {
  return movementOf(fieldOf(parsedOf(text), 'movement'));
}

export function readSettings(text: string | null, table: readonly ActionDef[]): Settings {
  const parsed: unknown = parsedOf(text);
  if (parsed === undefined) return DEFAULT_SETTINGS;
  const graphics: unknown = fieldOf(parsed, 'graphics');
  const display: Display | undefined = readDisplay(fieldOf(graphics, 'display'));
  const showFps: unknown = fieldOf(graphics, 'showFps');
  const lensWater: unknown = fieldOf(graphics, 'lensWater');
  const streakEffects: unknown = fieldOf(graphics, 'streakEffects');
  return {
    graphics: {
      ...(display === undefined ? {} : { display }),
      quality: qualityOf(fieldOf(graphics, 'quality')),
      showFps: typeof showFps === 'boolean' ? showFps : DEFAULT_GRAPHICS.showFps,
      lensWater: typeof lensWater === 'boolean' ? lensWater : DEFAULT_GRAPHICS.lensWater,
      streakEffects: typeof streakEffects === 'boolean' ? streakEffects : DEFAULT_GRAPHICS.streakEffects,
    },
    loot: readLootFilter(fieldOf(parsed, 'loot')),
    controls: sanitizeOverrides(table, overridesOf(fieldOf(parsed, 'controls'))),
    movement: movementOf(fieldOf(parsed, 'movement')),
    heldSkills: heldSkillsOf(fieldOf(parsed, 'heldSkills')),
  };
}

export function mergeSettings(current: Settings, change: Partial<Settings>): Settings {
  return { loot: change.loot ?? current.loot, graphics: change.graphics ?? current.graphics, controls: change.controls ?? current.controls, movement: change.movement ?? current.movement, heldSkills: change.heldSkills ?? current.heldSkills };
}

export function describePreset(preset: GraphicsPreset, includeRatio: boolean = true): string {
  const shadows: string = preset.shadows ? t('shadows {size}', { size: preset.shadowSize }) : t('no shadows');
  const bloom: string = preset.bloom ? t('bloom on') : t('bloom off');
  return [...(includeRatio ? [t('pixels x{ratio}', { ratio: preset.pixelRatioCap })] : []), shadows, bloom, tn('{count} light', '{count} lights', preset.lights), t('effects {percent}%', { percent: Math.round(preset.effectsDensity * 100) })].join(' · ');
}
