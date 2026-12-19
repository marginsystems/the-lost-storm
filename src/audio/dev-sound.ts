export const DEV_SOUND = {
  param: 'sound',
  on: '1',
} as const;

export function soundAllowed(dev: boolean, search: string): boolean {
  if (new URLSearchParams(search).get('mute') === '1') return false;
  if (!dev) return true;
  return new URLSearchParams(search).get(DEV_SOUND.param) === DEV_SOUND.on;
}

export function audibleAssetBase(assetBase: unknown, dev: boolean, search: string): unknown {
  return soundAllowed(dev, search) ? assetBase : null;
}
