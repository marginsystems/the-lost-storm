import type { AttachmentDef, RigDef, RigSocket, RigStanceClips } from './types.ts';

export function seatFor(rig: RigDef, attachment: AttachmentDef): RigSocket | undefined {
  const stanceSeat: RigSocket | undefined = attachment.stance === null ? undefined : rig.clips.stances[attachment.stance]?.sockets[attachment.socket];
  return stanceSeat ?? rig.sockets[attachment.socket];
}

export function seatProblems(rigs: Iterable<RigDef>): string[] {
  return [...rigs].flatMap((rig: RigDef): string[] =>
    Object.entries(rig.clips.stances).flatMap(([stance, clips]: readonly [string, RigStanceClips]): string[] =>
      Object.keys(clips.sockets)
        .filter((socket: string): boolean => rig.sockets[socket] === undefined)
        .map((socket: string): string => `rig ${rig.id} stance ${stance} re-seats ${socket}, which the rig has no socket for`),
    ),
  );
}
