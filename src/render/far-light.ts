export const FAR_LIGHT = {
  near: 'pointLight.decay > 0.0',
  far: 'pointLight.decay == 0.0',
} as const;

const ASKED: string = `if ( ${FAR_LIGHT.near} ) `;

export function nearLampsOnly(chunk: string): string {
  const near: string = chunk.replaceAll(ASKED, '');
  if (near === chunk || near.includes(FAR_LIGHT.near) || near.includes(FAR_LIGHT.far)) throw new Error('The lights chunk asks for a far lamp in a way that cannot be left out');
  return near;
}
