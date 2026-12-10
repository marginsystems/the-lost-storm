import type { AttachmentDef, RigDef, RigSocket } from './types.ts';

export function seatFor(rig: RigDef, attachment: AttachmentDef): RigSocket | undefined {
  const stanceSeat: RigSocket | undefined = attachment.stance === null ? undefined : rig.clips.stances[attachment.stance]?.sockets[attachment.socket];
  return stanceSeat ?? rig.sockets[attachment.socket];
}
