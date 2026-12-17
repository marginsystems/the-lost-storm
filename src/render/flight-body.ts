import type { Object3D, Vector3 } from 'three';
import type { Phoenix } from './phoenix.ts';
import { createPhoenix } from './phoenix.ts';
import type { FlightMorph, MorphLook } from './flight-morph.ts';
import { createFlightMorph, FLIGHT_MORPH, morphLook, stepFlightMorph } from './flight-morph.ts';

export const FLIGHT = { height: 0.86, lift: 0.48, scale: 0.95, bank: 0.55, bankCap: 0.42, bodyRadius: 0.17, ember: 0.2, fire: 0xff7a1e } as const;

export interface FlightBody {
  step(dt: number, flying: boolean, turnDelta: number): number;
  dispose(): void;
}

interface Rest {
  readonly scale: Vector3;
  readonly position: Vector3;
}

export function createFlightBody(root: Object3D, model: Object3D, bodyHeight: number): FlightBody {
  let phoenix: Phoenix | null = null;
  const morph: FlightMorph = createFlightMorph();
  let wingClock: number = 0;
  let rest: Rest | null = null;
  const chestHeight: number = bodyHeight * FLIGHT_MORPH.chestShare;

  const shapeBody = (shaped: MorphLook): void => {
    if (rest === null && shaped.body >= 1) return;
    rest ??= { scale: model.scale.clone(), position: model.position.clone() };
    model.scale.copy(rest.scale).multiplyScalar(shaped.body);
    model.position.copy(rest.position).multiplyScalar(shaped.body);
    model.position.y += chestHeight * (1 - shaped.body);
    model.visible = shaped.bodyShown;
    if (shaped.body < 1) return;
    model.visible = true;
    rest = null;
  };

  const poseBird = (bird: Phoenix, dt: number, shaped: MorphLook, turnDelta: number): void => {
    if (bird.mesh.parent !== root) {
      bird.mesh.scale.setScalar(FLIGHT.scale);
      root.add(bird.mesh);
    }
    wingClock += dt;
    const birdY: number = FLIGHT.height + shaped.lift * FLIGHT.lift;
    bird.mesh.position.y = birdY;
    bird.mesh.rotation.z = Math.max(-FLIGHT.bankCap, Math.min(FLIGHT.bankCap, -turnDelta * FLIGHT.bank)) * shaped.unfold;
    const bottom: number = chestHeight * (1 - shaped.body);
    const top: number = chestHeight + (bodyHeight - chestHeight) * shaped.body;
    bird.pose({
      clock: wingClock,
      form: shaped.form,
      unfold: shaped.unfold,
      ember: shaped.ember,
      bottom: (bottom - birdY) / FLIGHT.scale,
      top: (top - birdY) / FLIGHT.scale,
      radius: (bodyHeight * FLIGHT.bodyRadius * Math.max(shaped.body, FLIGHT.ember)) / FLIGHT.scale,
    });
  };

  return {
    step(dt: number, flying: boolean, turnDelta: number): number {
      stepFlightMorph(morph, flying, dt);
      const shaped: MorphLook = morphLook(morph.shift);
      if (shaped.birdShown) {
        phoenix ??= createPhoenix();
        poseBird(phoenix, dt, shaped, turnDelta);
      } else if (phoenix?.mesh.parent === root) {
        phoenix.mesh.removeFromParent();
        wingClock = 0;
      }
      shapeBody(shaped);
      return shaped.heat;
    },
    dispose(): void {
      phoenix?.dispose();
      phoenix = null;
      morph.shift = 0;
      shapeBody(morphLook(0));
    },
  };
}
