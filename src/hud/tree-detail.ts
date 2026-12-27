import { placeTint } from './chart-model.ts';
import { iconSvg } from './icons.ts';
import { placeFamily } from './weapon-family.ts';
import type { Content, SkillTreeNodeDef, WeaponGroup } from '../../sim/content/types.ts';
import { chartDensity, type OverviewPlace, type PlaceMark } from './chart-overview.ts';
import { ART_BAKE, artCanvas, type ArtCanvas, artSource } from './tree-art/bake.ts';
import { placeArt } from './tree-art/index.ts';
import { createVisibleBakes, type VisibleBakes } from './tree-bakes.ts';
import { bakeFace, bakePictures, drawBakedFace, type PictureSize, type PictureSizes, TREE_PICTURE, type TreePicture, wantsSharp } from './tree-picture.ts';
import { createSharpShelf, type SharpShelf } from './tree-sharp.ts';
import { PLACE_PATHS, placeShape } from './tree-shape.ts';
import type { PlaceShape } from './tree-shape.ts';

type DetailPen = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

interface Picture {
  readonly source: string | null;
  readonly faces: Map<string, Face>;
  kept: TreePicture | null;
}

export interface TreeDetail {
  add(button: HTMLButtonElement, node: SkillTreeNodeDef): void;
  revision(): number;
  begin(): void;
  prepare(): void;
  settle(): void;
  rest(): void;
  draw(pen: CanvasRenderingContext2D, place: OverviewPlace, mark: PlaceMark, x: number, y: number, radius: number): void;
}

interface Face {
  readonly badge: ArtCanvas | null;
  readonly key: string;
  readonly tint: string;
  readonly button: HTMLButtonElement;
  readonly outline: Path2D;
  readonly node: SkillTreeNodeDef;
  readonly picture: Picture;
}

function outlineOf(shape: PlaceShape | null, ability: boolean): Path2D {
  if (shape !== null) return new Path2D(PLACE_PATHS[shape]);
  const path: Path2D = new Path2D();
  if (ability) path.roundRect(0, 0, 100, 100, 17);
  else path.arc(50, 50, 50, 0, 2 * Math.PI);
  return path;
}

function paintFace(pen: DetailPen, face: Face, picture: TreePicture | null, tint: string, mark: PlaceMark): void {
  const { outline, node, button } = face;
  const taken: boolean = mark === 'taken';
  const bright: boolean = mark === 'open' || mark === 'route';
  const rim: string = taken ? tint : bright ? '#dce4ef' : '#434954';
  if (node.mastery !== null || taken || bright) {
    pen.save();
    pen.globalAlpha *= taken || bright ? 0.28 : 0.18;
    pen.lineWidth = node.mastery === null ? 32 : 45;
    pen.strokeStyle = node.mastery === null ? rim : tint;
    pen.stroke(outline);
    pen.restore();
  }
  if (node.kind === 'keystone') {
    pen.save();
    pen.translate(50, 50);
    pen.rotate(Math.PI / 4);
    pen.fillStyle = node.mastery === null || !taken ? rim : tint;
    const half: number = node.mastery === null ? 41 : 47;
    pen.fillRect(-half, -half, 2 * half, 2 * half);
    pen.fillStyle = '#090c12';
    pen.fillRect(3 - half, 3 - half, 2 * half - 6, 2 * half - 6);
    pen.restore();
  }
  pen.strokeStyle = '#060910';
  pen.lineWidth = 18;
  pen.stroke(outline);
  if (node.variants.length > 0 || node.unlock !== null) {
    pen.strokeStyle = rim;
    pen.lineWidth = 16;
    pen.stroke(outline);
    pen.strokeStyle = '#090c12';
    pen.lineWidth = 11;
    pen.stroke(outline);
  }
  pen.fillStyle = '#10151d';
  pen.fill(outline);
  pen.clip(outline);
  if (picture !== null) {
    const art: CanvasImageSource = taken ? picture.colour : picture.grey ?? picture.colour;
    const alpha: number = pen.globalAlpha;
    pen.globalAlpha *= taken && !button.classList.contains('unheld') ? 1 : bright ? 0.85 : 0.45;
    const fallback: boolean = !taken && picture.grey === null;
    if (fallback) {
      pen.save();
      pen.filter = 'grayscale(1)';
    }
    pen.drawImage(art, 5, 5, 90, 90);
    if (fallback) pen.restore();
    pen.globalAlpha = alpha;
  }
  pen.strokeStyle = rim;
  pen.lineWidth = taken || bright ? 11 : 8;
  pen.stroke(outline);
}

function drawFace(pen: CanvasRenderingContext2D, face: Face, picture: TreePicture | null, tint: string, mark: PlaceMark): void {
  const baked: CanvasImageSource | undefined = mark === 'idle' || mark === 'shut' ? picture?.faces.get(face.key) : undefined;
  if (baked === undefined) paintFace(pen, face, picture, tint, mark);
  else drawBakedFace(pen, baked);
}

async function bakeAll(source: string, faces: Iterable<Face>, size: PictureSize): Promise<TreePicture> {
  const picture: TreePicture = await bakePictures(source, size.art);
  if (picture.grey === null) return picture;
  for (const face of faces) {
    const baked: CanvasImageSource | null = bakeFace(size.face, (pen: DetailPen): void => paintFace(pen, face, picture, face.tint, 'idle'));
    if (baked !== null) picture.faces.set(face.key, baked);
  }
  return picture;
}

export function reconcileButtons<T>(mounted: Set<T>, visible: ReadonlySet<T>, focused: T | null, show: (button: T) => void, hide: (button: T) => void): boolean {
  let left: number = 8;
  for (const button of mounted) {
    if (visible.has(button) || button === focused) continue;
    hide(button);
    mounted.delete(button);
    if (--left === 0) return false;
  }
  for (const button of visible) {
    if (mounted.has(button)) continue;
    show(button);
    mounted.add(button);
    if (--left === 0) return false;
  }
  return true;
}

export function createTreeDetail(content: Content, art: HTMLElement, sizes: PictureSizes): TreeDetail {
  const mounted: Set<HTMLButtonElement> = new Set<HTMLButtonElement>();
  const visible: Set<HTMLButtonElement> = new Set<HTMLButtonElement>();
  const faces: Map<string, Face> = new Map<string, Face>();
  const pictures: Map<string, Picture> = new Map<string, Picture>();
  let version: number = 0;
  let settled: boolean = false;
  const badges: Map<string, ArtCanvas> = new Map<string, ArtCanvas>();
  const badgeOf = (group: WeaponGroup | null): ArtCanvas | null => {
    if (group === null) return null;
    const known: ArtCanvas | undefined = badges.get(group.icon);
    if (known !== undefined) return known;
    const image: HTMLImageElement = new Image();
    const badge: ArtCanvas | null = artCanvas();
    if (badge === null) return null;
    image.addEventListener('load', (): void => {
      badge.pen.drawImage(image, 0, 0, ART_BAKE.size, ART_BAKE.size);
      version += 1;
    }, { once: true });
    const svg: string = iconSvg(group.icon).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" color="#abb5c2" ');
    image.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
    badges.set(group.icon, badge);
    return badge;
  };
  let queue: Promise<void> = Promise.resolve();
  const { sharp } = sizes;
  const bakes: VisibleBakes | null = sharp === null ? null : createVisibleBakes(async (source: string): Promise<void> => {
    const picture: Picture | undefined = pictures.get(source);
    if (picture !== undefined) picture.kept = await bakeAll(source, picture.faces.values(), sizes.kept);
  }, (): void => {
    version += 1;
  });
  const shelf: SharpShelf<TreePicture> | null = sharp === null ? null : createSharpShelf<TreePicture>(TREE_PICTURE.sharpPictures, async (source: string): Promise<TreePicture | null> => {
    const picture: Picture | undefined = pictures.get(source);
    const baked: TreePicture | null = picture === undefined ? null : await bakeAll(source, picture.faces.values(), sharp);
    return baked === null || baked.grey === null ? null : baked;
  }, (): void => {
    version += 1;
  });
  const pictureFor = ({ source, kept }: Picture, diameter: number): TreePicture | null => {
    if (kept === null && source !== null) bakes?.want(source);
    if (shelf === null || source === null || kept === null || !wantsSharp(sizes, diameter)) return kept;
    return shelf.want(source) ?? kept;
  };
  return {
    add(button: HTMLButtonElement, node: SkillTreeNodeDef): void {
      const source: string | null = artSource(placeArt(content, node) ?? 'none');
      const known: Picture | undefined = pictures.get(source ?? '');
      const picture: Picture = known ?? { source, faces: new Map<string, Face>(), kept: null };
      if (source !== null && known === undefined) {
        pictures.set(source, picture);
        if (bakes === null) queue = queue.then(async (): Promise<void> => {
          picture.kept = await bakeAll(source, picture.faces.values(), sizes.kept);
          version += 1;
          return undefined;
        }).catch((): void => undefined);
      }
      const shape: PlaceShape | null = placeShape(content, node);
      const tint: string = placeTint(content, node);
      const key: string = `${shape ?? 'round'}:${node.kind}:${node.unlock !== null}:${node.variants.length > 0}:${node.mastery === null ? '' : tint}`;
      const face: Face = { badge: badgeOf(placeFamily(content, node)), key, tint, button, node, picture, outline: outlineOf(shape, node.unlock !== null) };
      picture.faces.set(key, face);
      faces.set(node.id, face);
    },
    revision: (): number => version,
    begin(): void {
      visible.clear();
      settled = false;
      bakes?.begin();
      shelf?.begin();
    },
    prepare: (): void => bakes?.step(),
    settle(): void {
      shelf?.step();
      if (settled) return;
      const focused: Element | null = document.activeElement;
      settled = reconcileButtons(mounted, visible, focused instanceof HTMLButtonElement ? focused : null,
        (button: HTMLButtonElement): void => { art.appendChild(button); },
        (button: HTMLButtonElement): void => button.remove());
    },
    rest(): void {
      bakes?.begin();
      shelf?.clear();
    },
    draw(pen: CanvasRenderingContext2D, place: OverviewPlace, mark: PlaceMark, x: number, y: number, radius: number): void {
      const face: Face | undefined = faces.get(place.id);
      if (face === undefined) return;
      visible.add(face.button);
      pen.save();
      pen.translate(x - radius, y - radius);
      pen.scale(radius / 50, radius / 50);
      if (mark === 'shut') pen.globalAlpha *= 0.26;
      pen.save();
      drawFace(pen, face, pictureFor(face.picture, 2 * radius * chartDensity()), place.tint, mark);
      pen.restore();
      if (face.badge !== null) {
        pen.fillStyle = mark === 'taken' && face.button.classList.contains('unheld') ? '#702f25' : '#06090e';
        pen.beginPath();
        pen.roundRect(60, 60, 46, 46, 9);
        pen.fill();
        pen.drawImage(face.badge.image, 64, 64, 38, 38);
      }
      pen.restore();
    },
  };
}
