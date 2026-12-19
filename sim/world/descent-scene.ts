export interface DescentScene {
  readonly rim: readonly string[];
  readonly boundary: string;
  readonly bank: string;
  readonly road: string;
  readonly verge: string;
  readonly court: string;
  readonly landmark: string;
  readonly ruin: string;
  readonly rubble: string;
  readonly lamp: string;
}

const COPSE: DescentScene = {
  rim: ['street_tree_near', 'still_tree_tall_rim', 'still_rock_chunk_a', 'stump'],
  boundary: 'torn_hearth', bank: 'black_rock', road: 'worn_path', verge: 'meadow', court: 'lichen_stone',
  landmark: 'still_tree_tall', ruin: 'stump', rubble: 'still_scree', lamp: 'post_lantern_lit',
};
const QUAY: DescentScene = {
  rim: ['street_ruin_near', 'sunken_cart', 'reeds', 'still_slab_pile'],
  boundary: 'wicks_harbour', bank: 'sluice_water', road: 'wet_planks', verge: 'mud', court: 'cobble',
  landmark: 'sunken_cart', ruin: 'barrel', rubble: 'reeds', lamp: 'wick_lantern_lit',
};
const MARKET: DescentScene = {
  rim: ['street_ruin_near', 'street_tree_near', 'still_slab_pile', 'lampbreak_barrel_wreck'],
  boundary: 'bleeding_street', bank: 'black_rock', road: 'cobble', verge: 'dirt', court: 'ruined_road',
  landmark: 'still_cart', ruin: 'crate', rubble: 'lampbreak_barrel_wreck', lamp: 'gate_lantern_lit',
};
const QUARRY: DescentScene = {
  rim: ['cave_spire', 'cave_column', 'cave_crystal_big', 'cave_rock_chunk_a'],
  boundary: 'expedition_siftworks', bank: 'cave_bed', road: 'cave_track', verge: 'cave_gravel', court: 'cave_stone',
  landmark: 'cave_crystal_big', ruin: 'cave_column', rubble: 'cave_shards', lamp: 'cave_lantern',
};
const FOUNDRY: DescentScene = {
  rim: ['lava_spire_tall', 'basalt_spires', 'lava_charred_tree_near', 'lava_rubble_heap'],
  boundary: 'crossing_works', bank: 'scorch_bed', road: 'basalt_causeway', verge: 'cooled_crust', court: 'scorched_stone',
  landmark: 'basalt_spire', ruin: 'basalt_column', rubble: 'lava_shards', lamp: 'brazier',
};
const CLOISTER: DescentScene = {
  rim: ['hall_column_rim', 'street_ruin_near', 'still_slab_pile', 'hall_column_broken'],
  boundary: 'first_margin', bank: 'basalt', road: 'worn_marble', verge: 'lichen_stone', court: 'hall_inlay',
  landmark: 'hall_column', ruin: 'hall_column_broken', rubble: 'rubble_shard', lamp: 'hall_brazier',
};

export function setting(id: string, alternate: boolean): DescentScene {
  if (id.startsWith('under_hall')) return alternate ? QUARRY : CLOISTER;
  if (id.startsWith('lava_depths') || id.startsWith('storm_')) return alternate ? FOUNDRY : QUARRY;
  if (id.startsWith('still_reach') || id === 'open_crossing') return alternate ? QUAY : COPSE;
  if (id.startsWith('mended_ways') || id === 'torn_hearth' || id === 'lampbreak_road') return alternate ? COPSE : MARKET;
  if (id === 'dam_of_hours') return alternate ? QUAY : FOUNDRY;
  return alternate ? CLOISTER : MARKET;
}
