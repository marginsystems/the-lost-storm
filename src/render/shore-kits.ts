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

export const SHORE_KITS: ReadonlyMap<string, BoundaryKit> = new Map<string, BoundaryKit>([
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
  return zone.walls === null && zone.terrain === null ? SHORE_KITS.get(zone.id) : undefined;
}

function mode(env: ImportMetaEnv | undefined): string | undefined {
  return env?.MODE;
}

export const STONE_ONLY: boolean = mode(import.meta.env) === CRAZYGAMES_MODE;
