import { AdditiveBlending, Color, type Group, InstancedMesh, MeshBasicMaterial, Object3D, OctahedronGeometry, Vector3 } from 'three';

const FLUE = { count: 24, x: 2.85, y: 5.84, z: -2.55, radius: 0.024, plume: 1.7 } as const;
const BURST = {
  count: 128,
  gravity: 19,
  time: 1.05,
  height: 1.58,
  face: 0.53,
  x: 0.63,
  z: -1.2,
  radius: 0.018,
  trail: 0.028,
  launch: 4.6,
  spread: 3.4,
  rise: 6.6,
  lag: 0.038,
} as const;

interface Sparks {
  update(age: number, stroke: number, seconds: number): void;
  dispose(): void;
}

function grain(seed: number): number {
  const value = Math.sin(seed * 12.9898) * 43758.5453;
  return value - Math.floor(value);
}

export function forgeSparks(root: Group): Sparks {
  const mesh = new InstancedMesh(new OctahedronGeometry(1), new MeshBasicMaterial({ blending: AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false }), BURST.count + FLUE.count);
  mesh.frustumCulled = false;
  mesh.visible = false;
  root.add(mesh);
  const point = new Object3D();
  const axis = new Vector3(0, 1, 0);
  const velocity = new Vector3();
  const color = new Color();
  return {
    update(age: number, stroke: number, seconds: number): void {
      mesh.visible = true;
      let count = 0;
      for (let i = 0; i < FLUE.count; i++) {
        const t = (seconds * (0.4 + grain(i + 7)) + grain(i)) % 1;
        const radius = FLUE.radius * (1 - t);
        point.scale.set(radius, radius * 1.8, radius);
        point.quaternion.identity();
        point.position.set(FLUE.x + grain(i + 2) - 0.5 + t * t * 0.53, FLUE.y + t * FLUE.plume, FLUE.z + 0.61 * Math.sin(i + t));
        point.updateMatrix();
        mesh.setMatrixAt(count, point.matrix);
        mesh.setColorAt(count, color.setRGB(2 * (1 - t), 0.4 * (1 - t), 0.018));
        count++;
      }
      const active = age >= 0 && age < BURST.time ? BURST.count : 0;
      for (let i = 0; i < active; i++) {
        const seed = (stroke * BURST.count + i) * 8;
        const t = age - BURST.lag * grain(seed);
        const life = BURST.time * (0.39 + 0.61 * grain(seed + 1));
        if (t < 0 || t >= life) continue;
        const sign = i % 2 === 1 ? -1 : 1;
        const vx = sign * (0.8 + grain(seed + 2) * BURST.launch);
        const vy = grain(seed + 3) * BURST.rise;
        const vz = (grain(seed + 4) - 0.25) * BURST.spread;
        const y = BURST.height + t * (vy - (BURST.gravity * t) / 2);
        if (y < 0) continue;
        point.position.set(BURST.x + sign * BURST.face + vx * t, y, BURST.z + vz * t + grain(seed + 5) * 0.45);
        velocity.set(vx, vy - BURST.gravity * t, vz);
        const heat = 1 - t / life;
        const size = BURST.radius * (0.44 + grain(seed + 6)) * Math.sqrt(heat);
        point.scale.set(size, size + velocity.length() * BURST.trail * heat, size);
        point.quaternion.setFromUnitVectors(axis, velocity.normalize());
        point.updateMatrix();
        mesh.setMatrixAt(count, point.matrix);
        mesh.setColorAt(count, color.setRGB(4 * heat, 1.55 * heat ** 3, 0.31 * heat ** 6));
        count++;
      }
      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    },
    dispose(): void {
      mesh.dispose();
      mesh.geometry.dispose();
      mesh.material.dispose();
    },
  };
}
