import { placeTint } from './chart-model.ts';
import { iconSvg } from './icons.ts';
import { placeFamily } from './weapon-family.ts';
import type { Content, SkillTreeNodeDef, WeaponGroup } from '../../sim/content/types.ts';
import type { OverviewPlace, PlaceMark } from './chart-overview.ts';
import { ART_BAKE, artCanvas, type ArtCanvas, artSource, greyPixels } from './tree-art/bake.ts';
import { placeArt } from './tree-art/index.ts';
import { PLACE_PATHS, placeShape } from './tree-shape.ts';
import type { PlaceShape } from './tree-shape.ts';

type DetailPen = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

interface Picture {
  readonly faces: Map<string, Face>;
  readonly sprites: Map<string, CanvasImageSource>;
  colour: CanvasImageSource | null;
  grey: CanvasImageSource | null;
}

export interface TreeDetail {
  add(button: HTMLButtonElement, node: SkillTreeNodeDef): void;
  revision(): number;
  begin(): void;
  settle(): void;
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

async function prepare(source: string, picture: Picture): Promise<void> {
  const image: HTMLImageElement = new Image();
  image.src = source;
  await image.decode();
  picture.colour = image;
  const colour: ArtCanvas | null = artCanvas();
  const grey: ArtCanvas | null = artCanvas();
  if (colour === null || grey === null) return;
  colour.pen.drawImage(image, 0, 0, ART_BAKE.size, ART_BAKE.size);
  const pixels: ImageData = colour.pen.getImageData(0, 0, ART_BAKE.size, ART_BAKE.size);
  greyPixels(pixels.data);
  grey.pen.putImageData(pixels, 0, 0);
  picture.colour = colour.image;
  picture.grey = grey.image;
}

function paintFace(pen: DetailPen, face: Face, tint: string, mark: PlaceMark): void {
  const { outline, node, picture, button } = face;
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
  const art: CanvasImageSource | null = taken ? picture.colour : picture.grey ?? picture.colour;
  if (art !== null) {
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

function drawFace(pen: CanvasRenderingContext2D, face: Face, tint: string, mark: PlaceMark): void {
  const { picture } = face;
  if (picture.grey === null || mark === 'taken' || mark === 'open' || mark === 'route') {
    paintFace(pen, face, tint, mark);
    return;
  }
  const sprite: CanvasImageSource | undefined = picture.sprites.get(face.key);
  if (sprite === undefined) paintFace(pen, face, tint, mark);
  else pen.drawImage(sprite, -14, -14);
}

function cacheFaces(picture: Picture): void {
  for (const face of picture.faces.values()) {
    const surface: ArtCanvas | null = artCanvas();
    if (surface === null) return;
    const brush: DetailPen = surface.pen;
    brush.translate(14, 14);
    brush.lineJoin = 'round';
    paintFace(brush, face, face.tint, 'idle');
    picture.sprites.set(face.key, surface.image);
  }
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

export function createTreeDetail(content: Content, viewport: HTMLElement, art: HTMLElement): TreeDetail {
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
  return {
    add(button: HTMLButtonElement, node: SkillTreeNodeDef): void {
      const source: string | null = artSource(placeArt(content, node) ?? 'none');
      const known: Picture | undefined = pictures.get(source ?? '');
      const picture: Picture = known ?? { colour: null, grey: null, faces: new Map<string, Face>(), sprites: new Map<string, CanvasImageSource>() };
      if (source !== null && known === undefined) {
        pictures.set(source, picture);
        queue = queue.then(async (): Promise<void> => {
          await prepare(source, picture);
          cacheFaces(picture);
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
    },
    settle(): void {
      if (settled) return;
      const focused: Element | null = document.activeElement;
      settled = reconcileButtons(mounted, visible, focused instanceof HTMLButtonElement ? focused : null,
        (button: HTMLButtonElement): void => { art.appendChild(button); },
        (button: HTMLButtonElement): void => button.remove());
    },
    draw(pen: CanvasRenderingContext2D, place: OverviewPlace, mark: PlaceMark, x: number, y: number, radius: number): void {
      const face: Face | undefined = faces.get(place.id);
      if (face === undefined) return;
      visible.add(face.button);
      pen.save();
      pen.translate(x - radius, y - radius);
      pen.scale(radius / 50, radius / 50);
      if (mark === 'shut') pen.globalAlpha *= 0.26;
      if (viewport.classList.contains('searching') && !face.button.classList.contains('match')) pen.globalAlpha *= 0.22;
      pen.save();
      drawFace(pen, face, place.tint, mark);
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
