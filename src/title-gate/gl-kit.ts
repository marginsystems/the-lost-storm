export type GateContext = WebGL2RenderingContext;

export interface GateProgram {
  readonly program: WebGLProgram;
  spot(name: string): WebGLUniformLocation | null;
}

export interface GateMesh {
  readonly array: WebGLVertexArrayObject;
  readonly count: number;
}

export interface GateTexture {
  readonly texture: WebGLTexture;
}

const ANISOTROPY = 16;
const FLOAT_BYTES = 4;
const NOISE = { size: 128, seed: 9151 } as const;
const OCTAVES: readonly { readonly cells: number; readonly weight: number }[] = [{ cells: 8, weight: 0.6 }, { cells: 16, weight: 0.27 }, { cells: 32, weight: 0.13 }];

function shader(gl: GateContext, kind: number, source: string): WebGLShader {
  const made: WebGLShader | null = gl.createShader(kind);
  if (made === null) throw new Error('The gate could not make a shader');
  gl.shaderSource(made, source);
  gl.compileShader(made);
  return made;
}

export interface PendingProgram {
  readonly program: WebGLProgram;
  readonly parts: readonly WebGLShader[];
}

export function startProgram(gl: GateContext, vertex: string, fragment: string): PendingProgram {
  const program: WebGLProgram = gl.createProgram();
  const parts: readonly WebGLShader[] = [shader(gl, gl.VERTEX_SHADER, vertex), shader(gl, gl.FRAGMENT_SHADER, fragment)];
  parts.forEach((part: WebGLShader): void => gl.attachShader(program, part));
  gl.bindAttribLocation(program, 0, 'a_spot');
  gl.bindAttribLocation(program, 1, 'a_seed');
  gl.linkProgram(program);
  return { program, parts };
}

export function finishProgram(gl: GateContext, pending: PendingProgram): GateProgram {
  const { program, parts } = pending;
  if (gl.getProgramParameter(program, gl.LINK_STATUS) !== true) {
    const said: readonly (string | null)[] = parts.map((part: WebGLShader): string | null => gl.getShaderInfoLog(part));
    throw new Error(`The gate could not build a shader: ${[gl.getProgramInfoLog(program), ...said].filter((line: string | null): boolean => line !== null && line !== '').join(' ')}`);
  }
  parts.forEach((part: WebGLShader): void => gl.deleteShader(part));
  const spots: Map<string, WebGLUniformLocation | null> = new Map();
  return {
    program,
    spot(name: string): WebGLUniformLocation | null {
      const known: WebGLUniformLocation | null | undefined = spots.get(name);
      if (known !== undefined) return known;
      const found: WebGLUniformLocation | null = gl.getUniformLocation(program, name);
      spots.set(name, found);
      return found;
    },
  };
}

function newArray(gl: GateContext): WebGLVertexArrayObject {
  const array: WebGLVertexArrayObject = gl.createVertexArray();
  gl.bindVertexArray(array);
  return array;
}

function fill(gl: GateContext, place: number, size: number, data: Float32Array, divisor: number): void {
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(place);
  gl.vertexAttribPointer(place, size, gl.FLOAT, false, size * FLOAT_BYTES, 0);
  gl.vertexAttribDivisor(place, divisor);
}

export function gridSpots(columns: number, rows: number): Float32Array {
  const spots: Float32Array = new Float32Array((columns + 1) * (rows + 1) * 2);
  for (let row: number = 0; row <= rows; row += 1) {
    for (let column: number = 0; column <= columns; column += 1) {
      const at: number = (row * (columns + 1) + column) * 2;
      spots[at] = column / columns;
      spots[at + 1] = row / rows;
    }
  }
  return spots;
}

export function gridFaces(columns: number, rows: number): Uint32Array {
  const faces: Uint32Array = new Uint32Array(columns * rows * 6);
  for (let row: number = 0; row < rows; row += 1) {
    for (let column: number = 0; column < columns; column += 1) {
      const from: number = row * (columns + 1) + column;
      const above: number = from + columns + 1;
      faces.set([from, from + 1, above + 1, from, above + 1, above], (row * columns + column) * 6);
    }
  }
  return faces;
}

export function gridMesh(gl: GateContext, columns: number, rows: number): GateMesh {
  const array: WebGLVertexArrayObject = newArray(gl);
  fill(gl, 0, 2, gridSpots(columns, rows), 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  const faces: Uint32Array = gridFaces(columns, rows);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, faces, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return { array, count: faces.length };
}

export function scatter(count: number, seed: number): Float32Array {
  let state: number = seed;
  return Float32Array.from({ length: count * 4 }, (): number => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  });
}

export function seedMesh(gl: GateContext, count: number, seed: number, quads: boolean): GateMesh {
  const array: WebGLVertexArrayObject = newArray(gl);
  if (quads) fill(gl, 0, 2, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), 0);
  fill(gl, 1, 4, scatter(count, seed), quads ? 1 : 0);
  gl.bindVertexArray(null);
  return { array, count };
}

export type GatePicture = ImageBitmap;

export function pictureTexture(gl: GateContext, picture: GatePicture, grey: boolean, mipped: boolean): GateTexture {
  const texture: WebGLTexture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, grey ? gl.R8 : gl.RGBA8, grey ? gl.RED : gl.RGBA, gl.UNSIGNED_BYTE, picture);
  if (mipped) {
    gl.generateMipmap(gl.TEXTURE_2D);
    const anisotropic: EXT_texture_filter_anisotropic | null = gl.getExtension('EXT_texture_filter_anisotropic');
    if (anisotropic !== null) {
      const limit: unknown = gl.getParameter(anisotropic.MAX_TEXTURE_MAX_ANISOTROPY_EXT);
      if (typeof limit === 'number') gl.texParameterf(gl.TEXTURE_2D, anisotropic.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(limit, ANISOTROPY));
    }
  }
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mipped ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return { texture };
}

export interface FrameCopy {
  resize(width: number, height: number): void;
  take(): void;
}

export function frameCopy(gl: GateContext, unit: number): FrameCopy {
  const texture: WebGLTexture = gl.createTexture();
  let size: readonly [number, number] = [0, 0];
  let made: boolean = false;
  const bind = (): void => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
  };
  return {
    resize(width: number, height: number): void {
      size = [width, height];
      made = false;
    },
    take(): void {
      bind();
      if (made) {
        gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, size[0], size[1]);
        return;
      }
      gl.copyTexImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 0, 0, size[0], size[1], 0);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      made = true;
    },
  };
}

function smooth(share: number): number {
  return share * share * (3 - 2 * share);
}

export function noisePixels(size: number = NOISE.size): Uint8Array {
  const sheets: readonly ((x: number, y: number) => number)[] = OCTAVES.map(({ cells, weight }: { readonly cells: number; readonly weight: number }, index: number): ((x: number, y: number) => number) => {
    const sheet: Float32Array = scatter(cells * cells, NOISE.seed + index * 77);
    const pick = (x: number, y: number): number => sheet[(y % cells) * cells + (x % cells)] ?? 0;
    return (x: number, y: number): number => {
      const [left, low] = [Math.floor(x * cells), Math.floor(y * cells)];
      const [across, up] = [smooth(x * cells - left), smooth(y * cells - low)];
      const bottom: number = pick(left, low) * (1 - across) + pick(left + 1, low) * across;
      const top: number = pick(left, low + 1) * (1 - across) + pick(left + 1, low + 1) * across;
      return (bottom * (1 - up) + top * up) * weight;
    };
  });
  return Uint8Array.from({ length: size * size }, (_: unknown, index: number): number => {
    const sum: number = sheets.reduce((total: number, sheet: (x: number, y: number) => number): number => total + sheet((index % size) / size, Math.floor(index / size) / size), 0);
    return Math.round(Math.min(1, Math.max(0, (sum - 0.5) * 1.5 + 0.5)) * 255);
  });
}

export function noiseTexture(gl: GateContext): GateTexture {
  const texture: WebGLTexture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, NOISE.size, NOISE.size, 0, gl.RED, gl.UNSIGNED_BYTE, noisePixels());
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  return { texture };
}
