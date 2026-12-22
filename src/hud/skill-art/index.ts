import { bakePicture } from '../tree-art/bake.ts';
import { CORE_ART } from './core.ts';
import { HEARTH_ART } from './hearth.ts';
import { SHADOW_ART } from './shadow.ts';
import { STORM_ART } from './storm.ts';
import { TIDE_ART } from './tide.ts';

export const SKILL_ART: ReadonlyMap<string, string> = new Map<string, string>([...CORE_ART, ...STORM_ART, ...TIDE_ART, ...HEARTH_ART, ...SHADOW_ART]);

export const SKILL_ART_BAKE = { size: 192 } as const;

const PICTURES: Map<string, string> = new Map<string, string>();

export function artPicture(id: string): string | null {
  const known: string | undefined = PICTURES.get(id);
  if (known !== undefined) return known;
  const art: string | undefined = SKILL_ART.get(id);
  if (art === undefined) return null;
  const picture: string = `data:image/svg+xml,${encodeURIComponent(art)}`;
  PICTURES.set(id, picture);
  return picture;
}

export type ArtBake = (source: string) => Promise<string | null>;
export type ShownArt = Pick<Element, 'getAttribute' | 'setAttribute'>;

export interface SkillPictures {
  picture(id: string): string | null;
  bake(): Promise<void>;
}

export function createSkillPictures(ids: Iterable<string>, bake: ArtBake, shown: () => Iterable<ShownArt>): SkillPictures {
  const baked: Map<string, string> = new Map<string, string>();
  let baking: Promise<void> | null = null;
  const bakeOne = async (id: string): Promise<void> => {
    const painted: string | null = artPicture(id);
    const picture: string | null = painted === null ? null : await bake(painted);
    if (picture === null) return;
    baked.set(id, picture);
    for (const image of shown()) if (image.getAttribute('src') === painted) image.setAttribute('src', picture);
  };
  return {
    picture: (id: string): string | null => baked.get(id) ?? artPicture(id),
    bake(): Promise<void> {
      baking ??= [...ids].reduce((before: Promise<void>, id: string): Promise<void> => before.then((): Promise<void> => bakeOne(id)), Promise.resolve());
      return baking;
    },
  };
}

const SKILL_PICTURES: SkillPictures = createSkillPictures(
  SKILL_ART.keys(),
  (source: string): Promise<string | null> => bakePicture(source, SKILL_ART_BAKE.size),
  (): Iterable<ShownArt> => document.querySelectorAll('img.skill-art'),
);

export function bakeSkillArt(): Promise<void> {
  return SKILL_PICTURES.bake();
}

export function skillArt(id: string): string | null {
  const picture: string | null = SKILL_PICTURES.picture(id);
  return picture === null ? null : `<img class="skill-art" src="${picture}" alt="" draggable="false" decoding="async">`;
}
