import { Texture } from 'three';

export type ImageStart = (url: string, loaded: (texture: Texture) => void, failed: () => void) => Texture;

export interface SharedImage {
  readonly texture: Texture;
  readonly done: Promise<void>;
  readonly whole: () => Promise<boolean>;
}

export interface SharedImages {
  use(url: string): SharedImage;
  held(): number;
}

interface Load {
  readonly base: Texture;
  readonly arrived: Promise<boolean>;
}

interface Held {
  readonly use: () => SharedImage;
}

function startLoad(start: ImageStart, url: string, settle: (texture: Texture) => void, failed: () => void): Load {
  const started: Texture[] = [];
  const arrived: Promise<boolean> = new Promise<boolean>((resolve: (ok: boolean) => void): void => {
    started.push(
      start(
        url,
        (loaded: Texture): void => {
          settle(loaded);
          resolve(true);
        },
        (): void => {
          failed();
          resolve(false);
        },
      ),
    );
  });
  const base: Texture | undefined = started[0];
  if (base === undefined) throw new Error(`Image ${url} did not start loading`);
  return { base, arrived };
}

function holdImage(begin: (failed: () => void) => Load, unused: () => void): Held {
  const users: Map<Texture, Promise<boolean>> = new Map<Texture, Promise<boolean>>();
  let missing: boolean = false;
  const load = (): Load => begin((): void => {
    missing = true;
  });
  let current: Load = load();
  const arrive = async ({ base, arrived }: Load, texture: Texture): Promise<boolean> => {
    if (!(await arrived) || !users.has(texture)) return false;
    texture.flipY = base.flipY;
    texture.needsUpdate = true;
    return true;
  };
  const draw = (texture: Texture): Promise<boolean> => {
    texture.source = current.base.source;
    const shown: Promise<boolean> = arrive(current, texture);
    users.set(texture, shown);
    return shown;
  };
  const askAgain = (): void => {
    if (!missing) return;
    missing = false;
    current.base.dispose();
    current = load();
    for (const texture of users.keys()) void draw(texture);
  };
  return {
    use: (): SharedImage => {
      askAgain();
      const texture: Texture = new Texture();
      const first: Promise<boolean> = draw(texture);
      texture.addEventListener('dispose', (): void => {
        if (!users.delete(texture) || users.size > 0) return;
        unused();
        current.base.dispose();
      });
      return {
        texture,
        done: first.then((): void => undefined),
        whole: (): Promise<boolean> => {
          askAgain();
          return users.get(texture) ?? Promise.resolve(false);
        },
      };
    },
  };
}

export function createSharedImages(start: ImageStart, settle: (texture: Texture) => void): SharedImages {
  const images: Map<string, Held> = new Map<string, Held>();
  const hold = (url: string): Held => {
    const held: Held = holdImage((failed: () => void): Load => startLoad(start, url, settle, failed), (): void => {
      if (images.get(url) === held) images.delete(url);
    });
    images.set(url, held);
    return held;
  };
  return {
    use(url: string): SharedImage {
      return (images.get(url) ?? hold(url)).use();
    },
    held(): number {
      return images.size;
    },
  };
}
