import { BoxGeometry, CylinderGeometry, type Group, InstancedMesh, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PlaneGeometry, SphereGeometry } from 'three';
import { spillway } from './mill-finish.ts';

const BASIN = { size: [8.2, 4.48, 44, 24], color: 0x28575a, roughness: 0.23, metalness: 0.38, y: 0.55, z: -2.78 } as const;
const RIPPLE = { speed: 2.1, swell: 0.038, chop: 0.024, x: 5, z: 3, crossX: 8, crossZ: 9, rate: 3 } as const;
const JET = { size: [0.78, 1, 0.38, 10], color: 0x8cb5bb, opacity: 0.65, x: 3.68, y: 0.694, z: -1.27, trickle: 0.014, stroke: 0.071 } as const;
const LAMP = { color: 0xffca69, sides: [-3.91, 3.94], size: [0.232, 0.41, 0.236], y: 3.17, z: -0.443 } as const;
const SPRAY = {
  count: 152, high: 86, outlet: 115, size: [1, 5, 4], color: 0xa7d8d8, opacity: 0.48,
  angle: 2.39996, speed: 1.46, kinds: 5, rate: 0.12, phase: 0.618, radius: 0.012, step: 0.008,
  upperX: -2.95, upperSpan: 0.38, lowerX: -1.85, lowerSpan: 0.7, upperZ: -2.1, lowerZ: -2.97,
  height: 3.45, wheel: 3.04, center: -0.36, kick: 0.92, fall: 2.9, surface: 0.57, surge: 1.8, splash: 1.5,
  spread: 0.43, depth: 0.21, scatter: 0.74, stretch: 0.85, tail: 2, flatten: 0.76,
} as const;

export interface MillFlow {
  update(time: number, crank: number): void;
  dispose(): void;
}

export function millFlow(parent: Group): MillFlow {
  const pool = new Mesh(new PlaneGeometry(...BASIN.size), new MeshStandardMaterial({ color: BASIN.color, roughness: BASIN.roughness, metalness: BASIN.metalness, flatShading: true }));
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(0, BASIN.y, BASIN.z);
  pool.receiveShadow = true;
  const drops = new InstancedMesh(new SphereGeometry(...SPRAY.size), new MeshBasicMaterial({ color: SPRAY.color, transparent: true, opacity: SPRAY.opacity, depthWrite: false }), SPRAY.count);
  const clock = { value: 0 };
  const streams = spillway(clock);
  const jet = new Mesh(new CylinderGeometry(...JET.size), new MeshBasicMaterial({ color: JET.color, transparent: true, opacity: JET.opacity, depthWrite: false }));
  jet.position.set(JET.x, JET.y, JET.z);
  parent.add(jet);
  const lamp = new MeshBasicMaterial({ color: LAMP.color });
  const light: Mesh[] = [];
  for (const x of LAMP.sides) {
    const bulb = new Mesh(new BoxGeometry(...LAMP.size), lamp);
    bulb.position.set(x, LAMP.y, LAMP.z);
    parent.add(bulb);
    light.push(bulb);
  }
  parent.add(pool, drops, streams);
  streams.frustumCulled = drops.frustumCulled = false;
  const dummy: Object3D = new Object3D();

  const water = pool.geometry.getAttribute('position');
  return {
    update(time: number, crank: number): void {
      const pulse: number = Math.max(0, Math.cos(crank));
      const fall: number = time * RIPPLE.speed;
      for (let i: number = 0; i < water.count; i++) {
        const x: number = water.getX(i);
        const z: number = water.getY(i);
        water.setZ(i, RIPPLE.swell * Math.sin(fall + x * RIPPLE.x + z * RIPPLE.z) + RIPPLE.chop * Math.cos(x * RIPPLE.crossX - z * RIPPLE.crossZ - RIPPLE.rate * fall));
      }
      water.needsUpdate = true;
      clock.value = time;
      jet.scale.x = jet.scale.z = JET.trickle + JET.stroke * pulse;
      for (let i: number = 0; i < drops.count; i++) {
        const a: number = i * SPRAY.angle;
        const f: number = (time * (SPRAY.speed + i % SPRAY.kinds * SPRAY.rate) + i * SPRAY.phase) % 1;
        const high: boolean = i < SPRAY.high;
        const outlet: boolean = i >= SPRAY.outlet;
        const x: number = high ? SPRAY.upperX + SPRAY.upperSpan * Math.cos(a) : outlet ? JET.x : SPRAY.lowerX + SPRAY.lowerSpan * Math.sin(a);
        const y: number = high ? SPRAY.height + Math.sqrt(SPRAY.wheel ** 2 - (x - SPRAY.center) ** 2) + f * (SPRAY.kick - SPRAY.fall * f) : SPRAY.surface + f * (1 - f) * (outlet ? SPRAY.surge * pulse : SPRAY.splash);
        dummy.position.set(x + SPRAY.spread * Math.sin(a) * f, y, (outlet ? JET.z : high ? SPRAY.upperZ : SPRAY.lowerZ) + (SPRAY.depth + f * SPRAY.scatter) * Math.cos(a));
        dummy.scale.setScalar((SPRAY.radius + (i % SPRAY.kinds) * SPRAY.step) * (1 - f) * (outlet ? pulse : 1));
        dummy.scale.y *= high ? SPRAY.stretch + f * SPRAY.tail : SPRAY.flatten;
        dummy.updateMatrix();
        drops.setMatrixAt(i, dummy.matrix);
      }
      drops.instanceMatrix.needsUpdate = true;
    },
    dispose(): void {
      for (const item of [drops, streams, pool, jet]) {
        item.geometry.dispose();
        item.material.dispose();
      }
      drops.dispose();
      for (const item of light) item.geometry.dispose();
      lamp.dispose();
    },
  };
}
