export const BARE_SKIN: string = 'skin';
export const NETTED_SKIN: string = 'netted_skin';

export function isBareSkin(material: string): boolean {
  return material === BARE_SKIN || material === NETTED_SKIN;
}
