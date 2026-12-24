import type { Display } from './display.ts';
import { AUTO_DISPLAY } from './display.ts';
import type { LootFilter } from '../../sim/loot-filter.ts';
import type { KeyValueStore } from '../backend/backend.ts';
import type { ActionDef, ActionId, Movement, Overrides, RebindResult, ResolvedKeys, SlotDefault, Shipped } from './bindings.ts';
import { actionTable, freeMoveKeys, rebind, resolveKeys, sanitizeOverrides } from './bindings.ts';
import type { GraphicsPreset, GraphicsSettings, HeldSkills, Quality, Settings } from './settings.ts';
import { hasStoredGraphics, mergeSettings, PRESETS, readMovement, readSettings, SETTINGS_KEY } from './settings.ts';

export interface SettingsStore {
  get(): Settings;
  keys(): ResolvedKeys;
  preset(): GraphicsPreset;
  preparing(): boolean;
  setPreparing(on: boolean): void;
  adoptGraphicsDefault(graphics: GraphicsSettings): void;
  setLoot(filter: LootFilter): void;
  setQuality(quality: Quality): void;
  setDisplay(change: Partial<Display>): void;
  restartRequired(): boolean;
  resetGraphics(): void;
  setShowFps(show: boolean): void;
  setLensWater(on: boolean): void;
  setStreakEffects(on: boolean): void;
  setMovement(movement: Movement): void;
  setHeldSkills(mode: HeldSkills): void;
  rebind(action: ActionId, code: string): RebindResult;
  resetControls(): void;
  saved(): boolean;
  subscribe(listener: (settings: Settings) => void): void;
}

function sameGraphics(a: GraphicsSettings, b: GraphicsSettings): boolean {
  return a.display === b.display && a.quality === b.quality && a.showFps === b.showFps && a.lensWater === b.lensWater && a.streakEffects === b.streakEffects;
}

export function createSettingsStore(storage: KeyValueStore, slots: readonly SlotDefault[], build: Shipped): SettingsStore {
  const stored: string | null = storage.read(SETTINGS_KEY);
  let table: readonly ActionDef[] = actionTable(slots, build, readMovement(stored));
  let settings: Settings = readSettings(stored, table);
  const startup: Display = settings.graphics.display ?? AUTO_DISPLAY;
  let recommended: Quality = settings.graphics.quality;
  let customGraphics: boolean = hasStoredGraphics(stored);
  let keys: ResolvedKeys = resolveKeys(table, settings.controls);
  let saved = true;
  let preparing: boolean = false;
  const listeners: ((settings: Settings) => void)[] = [];
  const commit = (next: Settings): void => {
    settings = next;
    keys = resolveKeys(table, next.controls);
    const persisted: Omit<Settings, 'graphics'> | Settings = customGraphics ? next : { loot: next.loot, controls: next.controls, movement: next.movement, heldSkills: next.heldSkills };
    saved = storage.write(SETTINGS_KEY, JSON.stringify(persisted));
    for (const listener of listeners) listener(next);
  };
  const setControls = (controls: Overrides): void => {
    commit(mergeSettings(settings, { controls }));
  };
  const setGraphics = (graphics: GraphicsSettings): void => {
    const wasCustom: boolean = customGraphics;
    customGraphics = true;
    if (wasCustom && sameGraphics(graphics, settings.graphics)) return;
    commit(mergeSettings(settings, { graphics }));
  };
  return {
    get(): Settings {
      return settings;
    },
    keys(): ResolvedKeys {
      return keys;
    },
    preset(): GraphicsPreset {
      const base: GraphicsPreset = PRESETS[settings.graphics.quality];
      const { bloom, shadows }: Display = settings.graphics.display ?? AUTO_DISPLAY;
      return {
        ...base,
        bloom: bloom === 'auto' ? base.bloom : bloom === 'on',
        shadows: shadows === 'auto' ? base.shadows : shadows !== 'off',
        shadowSize: shadows === 'auto' || shadows === 'off' ? base.shadowSize : Number(shadows),
      };
    },
    preparing(): boolean {
      return preparing;
    },
    setPreparing(on: boolean): void {
      if (on === preparing) return;
      preparing = on;
      for (const listener of listeners) listener(settings);
    },
    setDisplay(change: Partial<Display>): void {
      setGraphics({ ...settings.graphics, display: { ...(settings.graphics.display ?? AUTO_DISPLAY), ...change } });
    },
    restartRequired(): boolean {
      return startup.samples !== (settings.graphics.display ?? AUTO_DISPLAY).samples;
    },
    resetGraphics(): void {
      setGraphics({ ...settings.graphics, quality: recommended, display: AUTO_DISPLAY });
    },
    adoptGraphicsDefault(graphics: GraphicsSettings): void {
      recommended = graphics.quality;
      if (customGraphics || sameGraphics(graphics, settings.graphics)) return;
      settings = mergeSettings(settings, { graphics });
      for (const listener of listeners) listener(settings);
    },
    setLoot(loot: LootFilter): void {
      commit(mergeSettings(settings, { loot }));
    },
    setQuality(quality: Quality): void {
      setGraphics({ ...settings.graphics, quality });
    },
    setShowFps(showFps: boolean): void {
      setGraphics({ ...settings.graphics, showFps });
    },
    setLensWater(lensWater: boolean): void {
      setGraphics({ ...settings.graphics, lensWater });
    },
    setStreakEffects(streakEffects: boolean): void {
      setGraphics({ ...settings.graphics, streakEffects });
    },
    setMovement(movement: Movement): void {
      if (movement === settings.movement) return;
      table = actionTable(slots, build, movement);
      commit(mergeSettings(settings, { movement, controls: sanitizeOverrides(table, movement === 'keys' ? freeMoveKeys(settings.controls) : settings.controls) }));
    },
    setHeldSkills(heldSkills: HeldSkills): void {
      if (heldSkills !== settings.heldSkills) commit(mergeSettings(settings, { heldSkills }));
    },
    rebind(action: ActionId, code: string): RebindResult {
      const result: RebindResult = rebind(table, settings.controls, action, code);
      if (result.kind === 'ok') setControls(result.overrides);
      return result;
    },
    resetControls(): void {
      if (Object.keys(settings.controls).length > 0) setControls({});
    },
    saved(): boolean {
      return saved;
    },
    subscribe(listener: (next: Settings) => void): void {
      listeners.push(listener);
    },
  };
}
