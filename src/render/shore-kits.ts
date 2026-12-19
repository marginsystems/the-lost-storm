import { floorOf } from '../../sim/world/descent-path.ts';
import type { ZoneDef } from '../../sim/content/types.ts';
import { CRAZYGAMES_MODE } from '../portal-content.ts';

export interface BoundaryKit {
  readonly pier: string;
  readonly courses: readonly [string, ...string[]];
  readonly surfaces: Readonly<Record<string, string>>;
}

const STREET: BoundaryKit = {
  pier: 'models/world/street_pier.glb',
  courses: ['models/world/street_breach.glb', 'models/world/street_course.glb', 'models/world/street_spikes.glb'],
  surfaces: { stone: 'cave_rock', cap: 'pale_ashlar', iron: 'iron', bronze: 'crossbow_bronze', foot: 'hall_dark' },
};

function kit(name: string, main: string, base: string, band: string, trim: string, cloth?: string): BoundaryKit {
  const path: string = 'models/boundaries/' + name;
  return {
    pier: path + '_2.glb',
    courses: [path + '_0.glb', path + '_1.glb'],
    surfaces: { main, base, band, trim, ...(cloth === undefined ? {} : { cloth }) },
  };
}

const EARLY_KITS: ReadonlyMap<string, BoundaryKit> = new Map<string, BoundaryKit>([
  ['crossing_works', kit('foundry', 'scorched_stone', 'cracked_basalt', 'iron', 'crossbow_bronze')],
  ['sluice_yard', kit('lock', 'lichen_stone', 'basalt', 'rusted_iron', 'clean_bronze')],
  ['holding_vault', kit('vault', 'ashlar', 'hall_dark', 'dark_steel', 'storm_gold')],
  ['lampbreak_road', kit('road', 'planks', 'drystone', 'iron', 'rusted_iron')],
  ['expedition_low_water_works', kit('weir', 'wet_planks', 'lichen_stone', 'rusted_iron', 'clean_bronze')],
  ['expedition_siftworks', kit('sift', 'planks', 'cave_rock', 'iron', 'crossbow_bronze')],
  ['expedition_borrowed_parish', kit('parish', 'lichen_stone', 'drystone', 'dark_steel', 'clean_bronze')],
  ['the_threshold', kit('threshold', 'pale_ashlar', 'worn_marble', 'hall_marble', 'storm_gold')],
  ['the_landing', kit('jetty', 'wet_planks', 'cobble', 'leather', 'crossbow_bronze')],
]);

export const SHORE_KITS: ReadonlyMap<string, BoundaryKit> = new Map<string, BoundaryKit>([
  ...EARLY_KITS,
  ['open_crossing', kit('crossing', 'planks', 'lichen_stone', 'iron', 'crossbow_bronze')],
  ['bleeding_street', STREET],
  ['wicks_harbour', kit('quay', 'wet_planks', 'planks', 'leather', 'rusted_iron')],
  ['torn_hearth', kit('hearth', 'drystone', 'scorched_stone', 'charred_planks', 'iron')],
  ['threads_seam', kit('loom', 'planks', 'ashlar', 'dark_steel', 'clean_bronze', 'burlap_red')],
  ['first_margin', kit('margin', 'worn_marble', 'basalt', 'hall_marble', 'storm_gold')],
  ['reeves_archive', kit('archive', 'planks', 'hall_dark', 'leather', 'clean_bronze', 'burlap_red')],
  ['dam_of_hours', kit('dam', 'steel', 'cracked_basalt', 'iron', 'crossbow_bronze')],
  ['the_first_book', kit('book', 'hall_marble', 'black_rock', 'storm_gold', 'coin_gold')],
  ['expedition_shutter_row', kit('shutter', 'wet_planks', 'cobble', 'worn_steel', 'iron', 'charred_planks')],
]);

export function shoreKit(zone: ZoneDef): BoundaryKit | undefined {
  return zone.walls === null && zone.terrain === null ? SHORE_KITS.get(floorOf(zone)?.boundary ?? zone.id) : undefined;
}

export function weatheredBank(zone: ZoneDef): boolean {
  return (floorOf(zone)?.boundary !== undefined || EARLY_KITS.has(zone.id)) && shoreKit(zone) !== undefined;
}

function mode(env: ImportMetaEnv | undefined): string | undefined {
  return env?.MODE;
}

export const STONE_ONLY: boolean = mode(import.meta.env) === CRAZYGAMES_MODE;
