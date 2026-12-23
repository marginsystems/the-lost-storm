import { BEYOND_FRAGMENT, BAR_FRAGMENT, BAR_VERTEX, FULL_VERTEX, LEAF_FRAGMENT, LEAF_VERTEX, PASSAGE_FRAGMENT, PASSAGE_VERTEX, PLATE_FRAGMENT, PLATE_VERTEX, POST_FRAGMENT, POST_VERTEX, SKY_FRAGMENT } from './shaders.ts';
import { FLAME_FRAGMENT, FLAME_VERTEX, MIST_FRAGMENT, MOTE_FRAGMENT, MOTE_VERTEX, RAIN_FRAGMENT, RAIN_VERTEX, RUSH_FRAGMENT, SHAFT_FRAGMENT } from './air-shaders.ts';
import { GATE_EYE, GATE_PASSAGE_EYE, GATE_WINDOWS, gateLens, gateView } from './frame.ts';
import type { GateView, GateWindow } from './frame.ts';
import { finishProgram, frameCopy, gridMesh, noiseTexture, pictureTexture, seedMesh, startProgram } from './gl-kit.ts';
import type { FrameCopy, GateContext, GateMesh, GatePicture, GateProgram, GateTexture, PendingProgram } from './gl-kit.ts';
import { GATE_MOTION } from './motion.ts';
import type { GatePose } from './motion.ts';

export const GATE_DRAWN = {
  plateGrid: { wide: [420, 238], tall: [210, 450] },
  leafGrid: [120, 220],
  passageGrid: [50, 12],
  embers: 90,
  dust: 260,
  puffs: 70,
  rain: 420,
  slide: 1.07,
  shaftFrom: 0.02,
  rushFrom: 0.002,
  frameUnit: 11,
  posts: [-3.98, 3.98],
  post: -1.74,
  depth: [0.009, 0.25],
  bars: { low: [-1.12, 1.12, 1.02, 1.42], high: [-1.12, 1.12, 4.72, 5.12] },
  barCells: { low: [0, 1, 0, 0.5], high: [0, 1, 0.5, 1] },
} as const;

export interface GatePictures {
  readonly plate: GatePicture;
  readonly shares: GatePicture;
  readonly depth: GatePicture;
  readonly sky: GatePicture;
  readonly far: GatePicture;
  readonly posts: GatePicture;
  readonly doors: GatePicture;
  readonly relief: GatePicture;
  readonly bars: GatePicture;
  readonly passage: GatePicture;
}

export interface GateMoment {
  readonly pose: GatePose;
  readonly time: number;
  readonly fire: number;
  readonly bolt: number;
  readonly fill: number;
  readonly flash: number;
  readonly sinceRelease: number | null;
  readonly sincePart: number | null;
  readonly mistAlone: number | null;
  readonly mistColour: readonly [number, number, number];
}

export interface GateRenderer {
  resize(width: number, height: number): void;
  draw(moment: GateMoment): void;
}

const PROGRAMS = {
  sky: [FULL_VERTEX, SKY_FRAGMENT],
  beyond: [FULL_VERTEX, BEYOND_FRAGMENT],
  passage: [PASSAGE_VERTEX, PASSAGE_FRAGMENT],
  leaf: [LEAF_VERTEX, LEAF_FRAGMENT],
  bar: [BAR_VERTEX, BAR_FRAGMENT],
  plate: [PLATE_VERTEX, PLATE_FRAGMENT],
  post: [POST_VERTEX, POST_FRAGMENT],
  shaft: [FULL_VERTEX, SHAFT_FRAGMENT],
  flame: [FLAME_VERTEX, FLAME_FRAGMENT],
  mote: [MOTE_VERTEX, MOTE_FRAGMENT],
  rain: [RAIN_VERTEX, RAIN_FRAGMENT],
  rush: [FULL_VERTEX, RUSH_FRAGMENT],
  mist: [FULL_VERTEX, MIST_FRAGMENT],
} as const;

type ProgramName = keyof typeof PROGRAMS;
type SamplerName = 'u_noise' | 'u_plate' | 'u_shares' | 'u_depth' | 'u_sky' | 'u_doors' | 'u_relief' | 'u_bars' | 'u_passage' | 'u_far' | 'u_posts';

const UNITS: Readonly<Record<SamplerName, number>> = { u_noise: 0, u_plate: 1, u_shares: 2, u_depth: 3, u_sky: 4, u_doors: 5, u_relief: 6, u_bars: 7, u_passage: 8, u_far: 9, u_posts: 10 };

interface GateKit {
  readonly gl: GateContext;
  readonly programs: ReadonlyMap<ProgramName, GateProgram>;
}

function buildPrograms(gl: GateContext): ReadonlyMap<ProgramName, GateProgram> {
  const names: readonly ProgramName[] = ['sky', 'beyond', 'passage', 'leaf', 'bar', 'plate', 'post', 'shaft', 'flame', 'mote', 'rain', 'rush', 'mist'];
  const pending: readonly (readonly [ProgramName, PendingProgram])[] = names.map((name: ProgramName): readonly [ProgramName, PendingProgram] => [name, startProgram(gl, PROGRAMS[name][0], PROGRAMS[name][1])]);
  return new Map(pending.map(([name, started]: readonly [ProgramName, PendingProgram]): readonly [ProgramName, GateProgram] => [name, finishProgram(gl, started)]));
}

function bindPictures(kit: GateKit, pictures: GatePictures): void {
  const { gl, programs } = kit;
  const textures: Readonly<Record<SamplerName, GateTexture>> = {
    u_noise: noiseTexture(gl),
    u_plate: pictureTexture(gl, pictures.plate, false, true),
    u_shares: pictureTexture(gl, pictures.shares, true, false),
    u_depth: pictureTexture(gl, pictures.depth, false, false),
    u_sky: pictureTexture(gl, pictures.sky, false, false),
    u_doors: pictureTexture(gl, pictures.doors, false, true),
    u_relief: pictureTexture(gl, pictures.relief, true, true),
    u_bars: pictureTexture(gl, pictures.bars, false, true),
    u_passage: pictureTexture(gl, pictures.passage, false, true),
    u_far: pictureTexture(gl, pictures.far, false, true),
    u_posts: pictureTexture(gl, pictures.posts, false, true),
  };
  const samplers: readonly SamplerName[] = ['u_noise', 'u_plate', 'u_shares', 'u_depth', 'u_sky', 'u_doors', 'u_relief', 'u_bars', 'u_passage', 'u_far', 'u_posts'];
  samplers.forEach((name: SamplerName): void => {
    gl.activeTexture(gl.TEXTURE0 + UNITS[name]);
    gl.bindTexture(gl.TEXTURE_2D, textures[name].texture);
  });
  programs.forEach((made: GateProgram): void => {
    gl.useProgram(made.program);
    samplers.forEach((name: SamplerName): void => gl.uniform1i(made.spot(name), UNITS[name]));
  });
}

function four(window: GateWindow): readonly [number, number, number, number] {
  return [window.left, window.right, window.low, window.high];
}

export function createGateRenderer(gl: GateContext, pictures: GatePictures, plateName: GateView['name']): GateRenderer {
  const programs: ReadonlyMap<ProgramName, GateProgram> = buildPrograms(gl);
  const kit: GateKit = { gl, programs };
  bindPictures(kit, pictures);
  const [plateAcross, plateUp] = GATE_DRAWN.plateGrid[plateName];
  const full: GateMesh = gridMesh(gl, 1, 1);
  const plate: GateMesh = gridMesh(gl, plateAcross, plateUp);
  const leaf: GateMesh = gridMesh(gl, GATE_DRAWN.leafGrid[0], GATE_DRAWN.leafGrid[1]);
  const passage: GateMesh = gridMesh(gl, GATE_DRAWN.passageGrid[0], GATE_DRAWN.passageGrid[1]);
  const embers: GateMesh = seedMesh(gl, GATE_DRAWN.embers, 71, false);
  const dust: GateMesh = seedMesh(gl, GATE_DRAWN.dust, 402, false);
  const puffs: GateMesh = seedMesh(gl, GATE_DRAWN.puffs, 977, false);
  const rain: GateMesh = seedMesh(gl, GATE_DRAWN.rain, 1311, true);
  const copy: FrameCopy = frameCopy(gl, GATE_DRAWN.frameUnit);
  let size: readonly [number, number] = [1, 1];
  let view: GateView = gateView(1, 1);

  const begin = (name: ProgramName, moment: GateMoment): GateProgram => {
    const made: GateProgram | undefined = programs.get(name);
    if (made === undefined) throw new Error(`The gate has no ${name} program`);
    const { pose } = moment;
    gl.useProgram(made.program);
    gl.uniformMatrix4fv(made.spot('u_lens'), false, gateLens(view.window));
    gl.uniform3f(made.spot('u_camera'), pose.across, pose.eye, GATE_EYE.z + pose.up);
    gl.uniform4f(made.spot('u_window'), ...four(GATE_WINDOWS[plateName]));
    gl.uniform4f(made.spot('u_doorWindow'), ...four(GATE_WINDOWS.door));
    gl.uniform4f(made.spot('u_passageWindow'), ...four(GATE_WINDOWS.passage));
    gl.uniform1f(made.spot('u_passageEye'), GATE_PASSAGE_EYE);
    gl.uniform4f(made.spot('u_view'), ...four(view.window));
    gl.uniform2f(made.spot('u_size'), size[0], size[1]);
    gl.uniform1f(made.spot('u_time'), moment.time);
    gl.uniform1f(made.spot('u_ring'), pose.ring);
    gl.uniform1f(made.spot('u_angle'), pose.angle);
    gl.uniform1f(made.spot('u_glow'), pose.glow);
    gl.uniform1f(made.spot('u_fill'), moment.fill);
    gl.uniform1f(made.spot('u_flash'), moment.flash);
    gl.uniform1f(made.spot('u_seam'), pose.seam);
    gl.uniform1f(made.spot('u_dawn'), pose.dawn);
    gl.uniform1f(made.spot('u_fire'), moment.fire);
    gl.uniform1f(made.spot('u_bolt'), moment.bolt);
    gl.uniform1f(made.spot('u_clear'), pose.clear);
    gl.uniform1f(made.spot('u_mist'), pose.mist);
    gl.uniform1f(made.spot('u_thin'), moment.mistAlone ?? -1);
    gl.uniform1f(made.spot('u_waited'), Math.max(0, (moment.sincePart ?? 0) - GATE_MOTION.cross.takes.mist));
    gl.uniform3f(made.spot('u_mistColour'), ...moment.mistColour);
    return made;
  };
  const faces = (mesh: GateMesh): void => {
    gl.bindVertexArray(mesh.array);
    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, 0);
  };
  const inDepth = (tested: boolean): void => {
    if (tested) gl.enable(gl.DEPTH_TEST);
    else gl.disable(gl.DEPTH_TEST);
  };
  const drawDoors = (moment: GateMoment): void => {
    const leaves: GateProgram = begin('leaf', moment);
    [-1, 1].forEach((side: number): void => {
      gl.uniform1f(leaves.spot('u_side'), side);
      faces(leaf);
    });
    inDepth(false);
    const bars: GateProgram = begin('bar', moment);
    const pairs = [{ side: -1, name: 'low', slide: moment.pose.low }, { side: 1, name: 'high', slide: moment.pose.high }] as const;
    pairs.forEach(({ side, name, slide }: (typeof pairs)[number]): void => {
      gl.uniform1f(bars.spot('u_side'), side);
      gl.uniform1f(bars.spot('u_slide'), slide * GATE_DRAWN.slide);
      gl.uniform4fv(bars.spot('u_bar'), GATE_DRAWN.bars[name]);
      gl.uniform4fv(bars.spot('u_barCell'), GATE_DRAWN.barCells[name]);
      faces(full);
    });
    inDepth(true);
  };
  const drawPosts = (name: 'post' | 'flame', moment: GateMoment): void => {
    const posts: GateProgram = begin(name, moment);
    GATE_DRAWN.posts.forEach((x: number): void => {
      gl.uniform2f(posts.spot('u_post'), x, GATE_DRAWN.post);
      faces(full);
    });
  };
  const drawMotes = (moment: GateMoment, kind: number, mesh: GateMesh, since: number): void => {
    const motes: GateProgram = begin('mote', moment);
    gl.uniform1i(motes.spot('u_kind'), kind);
    gl.uniform1f(motes.spot('u_since'), since);
    gl.uniform1f(motes.spot('u_scale'), (size[0] * -GATE_EYE.y) / (view.window.right - view.window.left));
    gl.bindVertexArray(mesh.array);
    gl.drawArrays(gl.POINTS, 0, mesh.count);
  };
  const drawRush = (moment: GateMoment): void => {
    if (moment.pose.rush < GATE_DRAWN.rushFrom) return;
    copy.take();
    const rush: GateProgram = begin('rush', moment);
    gl.uniform1f(rush.spot('u_rush'), moment.pose.rush);
    gl.uniform1i(rush.spot('u_frame'), GATE_DRAWN.frameUnit);
    gl.disable(gl.BLEND);
    faces(full);
    gl.enable(gl.BLEND);
  };
  const drawAir = (moment: GateMoment): void => {
    if (moment.pose.dawn > GATE_DRAWN.shaftFrom && moment.pose.clear < 1) {
      begin('shaft', moment);
      faces(full);
    }
    drawPosts('flame', moment);
    drawMotes(moment, 0, embers, 0);
    if (moment.sinceRelease !== null) drawMotes(moment, 1, dust, moment.sinceRelease);
    if (moment.sincePart !== null) drawMotes(moment, 2, puffs, moment.sincePart);
    begin('rain', moment);
    gl.bindVertexArray(rain.array);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, rain.count);
  };

  gl.disable(gl.CULL_FACE);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.depthFunc(gl.LEQUAL);
  gl.clearColor(0, 0, 0, 0);
  return {
    resize(width: number, height: number): void {
      size = [width, height];
      view = gateView(width, height);
      copy.resize(width, height);
      gl.viewport(0, 0, width, height);
    },
    draw(moment: GateMoment): void {
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const programFor = (name: ProgramName): GateProgram => begin(name, moment);
      inDepth(false);
      if (moment.mistAlone === null) {
        programFor('sky');
        faces(full);
        programFor('beyond');
        faces(full);
        inDepth(true);
        programFor('passage');
        faces(passage);
        drawDoors(moment);
        const front: GateProgram = programFor('plate');
        gl.uniform2f(front.spot('u_depthRange'), ...GATE_DRAWN.depth);
        faces(plate);
        gl.depthMask(false);
        drawPosts('post', moment);
        drawAir(moment);
        gl.depthMask(true);
        inDepth(false);
        drawRush(moment);
      }
      if (moment.pose.mist > 0) {
        programFor('mist');
        faces(full);
      }
      gl.bindVertexArray(null);
    },
  };
}
