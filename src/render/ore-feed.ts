import { type Group, Vector3, InstancedMesh, OctahedronGeometry, MeshStandardMaterial, Object3D } from 'three';
export const DRIVE = { period: 2.65, hit: 2.19, spill: 2.76, teeth: 36, pinion: 18, radius: 1.08, y: 2.7, face: -1.14, axis: -2.89 } as const;
const FEED = {
  start: 4.26,
  speed: 1.05,
  acceleration: 0.59,
  lip: 1.75,
  slope: 0.25,
  height: 4.82,
  radius: 0.6,
  impact: 3.82,
  spread: 0.21,
  pass: 0.39,
  slide: 0.77,
  fade: 1.08,
  clear: 1.32,
  turn: 2.4,
  drift: 0.29,
} as const;
const CHIPS = { count: 32, duration: 0.53, radius: 0.09, gravity: 14, speed: 4.6 } as const;
const axis = new Vector3(0, 0, 1);
function progress(value: number): number {
  return Math.min(1, Math.max(0, value));
}
function feed(rock: Group): (t: number, cycle: number) => void {
  const nodule = rock.getObjectByName('nodule');
  const pieces = rock.children.filter((part) => part !== nodule).map((part, i) => ({ part, home: part.position.clone(), offset: new Vector3(), side: Math.sin(i * 19), speed: Math.cos(i * 7) }));
  return (t, cycle): void => {
    const age = t - DRIVE.hit;
    rock.visible = cycle >= 0 && t >= 0 && age < FEED.clear;
    if (!rock.visible) return;
    const roll = Math.min(t, FEED.lip);
    const x = FEED.start - roll * (FEED.speed + FEED.acceleration * roll);
    const fall = progress((t - FEED.lip) / (DRIVE.hit - FEED.lip));
    const z = DRIVE.axis + FEED.drift * Math.sin(cycle * FEED.turn);
    const angle = cycle * FEED.turn + (FEED.start - x) / FEED.radius + fall;
    const y = FEED.height + x * FEED.slope;
    rock.position.set(x * (1 - fall) ** 2, y + (FEED.impact - y) * fall * fall, z);
    rock.rotation.z = age < 0 ? angle : 0;
    rock.scale.setScalar(progress(t / FEED.spread));
    if (nodule) nodule.visible = age < 0;
    for (const { part, home, offset, side, speed } of pieces) {
      part.visible = !nodule || age >= 0;
      if (!part.visible) continue;
      if (age < 0) {
        part.position.copy(home);
        part.rotation.set(0, 0, 0);
        part.scale.setScalar(1);
        continue;
      }
      offset.copy(home).applyAxisAngle(axis, angle);
      const a = age * (1 + 0.11 * speed),
        breakup = progress(a / FEED.spread),
        drop = progress(a / FEED.pass),
        slide = progress((a - FEED.pass) / FEED.slide);
      const burst = 4 * breakup * (1 - breakup);
      const floor = 1.34 - 0.74 * slide + 0.19 * Math.abs(Math.sin(slide * 9 + side)) * slide;
      part.position.set(
        offset.x * (1 + burst - 0.91 * breakup) + side * 0.78 * slide,
        offset.y * (1 - 0.74 * breakup) + burst * 0.24 + (floor - FEED.impact) * drop * drop,
        offset.z * (1 + breakup) * (1 - slide) + (-0.28 - z) * slide,
      );
      part.rotation.set(a * side * 11, a * speed * 6, angle + a * 9);
      part.scale.setScalar((1 - 0.58 * breakup) * (1 - progress((age - FEED.fade) / (FEED.clear - FEED.fade))));
    }
  };
}
export function oreFeed(root: Group, ore: Group): { update(time: number): void; dispose(): void } {
  const second = ore.clone();
  root.add(second);
  const first = feed(ore),
    next = feed(second);
  const chips = new InstancedMesh(new OctahedronGeometry(CHIPS.radius), new MeshStandardMaterial({ color: 0xac8c6a, roughness: 0.78 }), CHIPS.count);
  chips.frustumCulled = false;
  root.add(chips);
  const sample = new Object3D();
  return {
    update(time): void {
      const cycle = Math.floor(time / DRIVE.period),
        phase = time - cycle * DRIVE.period;
      const odd = cycle % 2;
      first(phase + odd * DRIVE.period, cycle - odd);
      next(phase + (1 - odd) * DRIVE.period, cycle + odd - 1);
      const t = time < DRIVE.hit ? -1 : (time - DRIVE.hit) % DRIVE.period;
      chips.visible = t >= 0 && t < CHIPS.duration;
      if (!chips.visible) return;
      const index = Math.floor((time - DRIVE.hit) / DRIVE.period);
      for (let i = 0; i < CHIPS.count; i++) {
        const a = i * FEED.turn + index;
        const dist = (0.15 + t * CHIPS.speed) * (0.7 + 0.3 * Math.cos(i));
        sample.position.set(
          dist * Math.cos(a),
          FEED.impact + t * (CHIPS.speed + 2 * Math.sin(i * 3) - CHIPS.gravity * t),
          DRIVE.axis + FEED.drift * Math.sin(index * FEED.turn) + dist * Math.sin(a),
        );
        sample.rotation.set(i + t * 13, a, t * 7);
        sample.scale.setScalar((1 - t / CHIPS.duration) * (1 + 0.44 * Math.cos(a)));
        sample.updateMatrix();
        chips.setMatrixAt(i, sample.matrix);
      }
      chips.instanceMatrix.needsUpdate = true;
    },
    dispose(): void {
      chips.geometry.dispose();
      chips.material.dispose();
      chips.dispose();
    },
  };
}
