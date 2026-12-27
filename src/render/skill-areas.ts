import { Color, type Scene } from 'three';
import type { AreaDelivery } from '../../sim/content/shape-types.ts';
import { areaReach } from '../../sim/world/areas.ts';
import type { AreaState, GroundLane, World } from '../../sim/world/types.ts';
import { createAuraRibbons, type AuraRibbons } from './aura-ribbons.ts';
import { useStudioFloor } from './ground-decal.ts';
import { createGroundLight, GROUND_LIGHT, type GroundLight, type GroundLightForm } from './ground-light.ts';

const AREA = {
  look: { fill: 0.25, band: 0.88, width: 0.105, wobble: 0.045, grain: 0.13 },
  fade: 0.2,
  glow: 0.48,
  pulse: 0.36,
  decay: 9,
} as const;

interface AreaMark {
  readonly lane: GroundLane;
  readonly light: GroundLight;
  readonly size: number;
}

interface Field {
  step(time: number, dt: number): void;
  dispose(): void;
}

export interface SkillAreas {
  step(world: World, dt: number): void;
  clear(): void;
}

function field(scene: Scene, area: AreaState, delivery: AreaDelivery): Field {
  const color: Color = new Color(area.skill.vfx.color);
  const round: boolean = delivery.length === 0;
  const ribbon: AuraRibbons | null = round && delivery.anchor === 'caster' ? createAuraRibbons(color, Math.random, area.skill.element === 'fire') : null;
  if (ribbon !== null) scene.add(ribbon.group);
  const lanes: GroundLane[] = [area, ...(area.fork?.arms ?? [])];
  const marks: AreaMark[] = lanes.map((lane: GroundLane): AreaMark => {
    const form: GroundLightForm = round
      ? { kind: 'round', radius: delivery.radius, arc: Math.PI * 2, inner: 0 }
      : { kind: 'lane', halfWidth: delivery.radius, start: 0, length: lane.reach };
    const light: GroundLight = createGroundLight(color, form, AREA.look);
    light.mesh.rotation.z = Math.atan2(-lane.toward.x, -lane.toward.z);
    useStudioFloor(light.mesh);
    scene.add(light.mesh);
    return { light, lane, size: light.mesh.scale.x };
  });
  return {
    step(time: number, dt: number): void {
      const scale: number = round && delivery.radius > 0 ? areaReach(area, delivery) / delivery.radius : 1;
      const fade: number = Math.min(1, Math.max(0, area.timeLeft / AREA.fade));
      const pulse: number = delivery.pulse > 0 ? Math.exp(-AREA.decay * (delivery.pulse - area.pulseLeft)) : 0;
      for (const { lane, light, size } of marks) {
        light.mesh.position.set(lane.pos.x, GROUND_LIGHT.height, lane.pos.z);
        light.mesh.scale.setScalar(size * scale);
        light.pose((AREA.glow + AREA.pulse * pulse) * fade, time);
      }
      ribbon?.moveTo(area.pos.x, area.pos.z);
      ribbon?.setTarget(fade);
      ribbon?.update(dt, time);
    },
    dispose(): void {
      for (const { light } of marks) light.dispose();
      ribbon?.dispose();
    },
  };
}

export function createSkillAreas(scene: Scene): SkillAreas {
  const fields: Map<AreaState, Field> = new Map<AreaState, Field>();
  return {
    step(world: World, dt: number): void {
      for (const [area, mark] of fields) {
        if (world.areas.includes(area)) continue;
        mark.dispose();
        fields.delete(area);
      }
      for (const area of world.areas) {
        const delivery = area.skill.delivery;
        if (delivery.type !== 'area') continue;
        const mark: Field = fields.get(area) ?? field(scene, area, delivery);
        fields.set(area, mark);
        mark.step(world.time, dt);
      }
    },
    clear(): void {
      for (const mark of fields.values()) mark.dispose();
      fields.clear();
    },
  };
}
