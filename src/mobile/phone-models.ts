export const PHONE_MODELS = {
  root: 'models/',
  folder: 'models/phone/',
  longestEdge: 256,
} as const;

export const PHONE_COPIED: readonly string[] = [
  'models/cave/rock_chunk_a.glb',
  'models/cave/rock_chunk_b.glb',
  'models/cave/scree_shards.glb',
  'models/creatures/golem.glb',
  'models/props/axe.glb',
  'models/props/barrel.glb',
  'models/props/basket.glb',
  'models/props/bowl.glb',
  'models/props/branches.glb',
  'models/props/brass_pot.glb',
  'models/props/chest.glb',
  'models/props/crate_a.glb',
  'models/props/crate_b.glb',
  'models/props/fire_pit.glb',
  'models/props/hammer.glb',
  'models/props/jug.glb',
  'models/props/lantern.glb',
  'models/props/pot.glb',
  'models/props/stool.glb',
  'models/props/stump.glb',
  'models/props/table.glb',
  'models/world/descent.glb',
  'models/characters/dawn-mage.glb',
  'models/characters/man.glb',
  'models/characters/wight_man.glb',
  'models/characters/wight_woman.glb',
  'models/weapons/millwheel.glb',
  'models/wear/mage/crops.glb',
  'models/wear/mage/default.glb',
  'models/wear/mage/ranger.glb',
  'models/wear/mage/uniforms.glb',
  'models/wear/man/armour.glb',
  'models/wear/man/hair.glb',
  'models/wear/man/long_hair.glb',
  'models/wear/man/peasant.glb',
  'models/wear/man/ranger.glb',
];

const copied: ReadonlySet<string> = new Set<string>(PHONE_COPIED);

export function phoneCopyOf(path: string): string {
  return `${PHONE_MODELS.folder}${path.slice(PHONE_MODELS.root.length)}`;
}

export function originalOf(path: string): string {
  return path.startsWith(PHONE_MODELS.folder) ? `${PHONE_MODELS.root}${path.slice(PHONE_MODELS.folder.length)}` : path;
}

export function modelFile(path: string, longestEdge: number): string {
  return longestEdge <= PHONE_MODELS.longestEdge && copied.has(path) ? phoneCopyOf(path) : path;
}
