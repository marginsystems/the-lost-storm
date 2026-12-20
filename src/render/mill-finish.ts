import { type Group, Matrix4, Mesh, MeshStandardMaterial, type Object3D, PlaneGeometry, ShaderMaterial } from 'three';

const NOISE: string = `
float millHash(vec2 p) {
  vec3 q = fract(p.xyx * vec3(.1031,.1030,.0973));
  q += dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float millNoise(vec2 p) {
  vec2 i=floor(p), f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(millHash(i),millHash(i+vec2(1,0)),f.x),
             mix(millHash(i+vec2(0,1)),millHash(i+1.),f.x),f.y);
}`;

const WEAR: string = `
  vec2 p = vMillLocal.xy;
  float r = length(p) / millPitch;
  float fleck = millNoise(p*125.);
  float pits = .52*millNoise(p*8.)+.29*millNoise(p*29.)+.19*fleck;
  float patina = smoothstep(.49,.71,pits+.09*(1.-smoothstep(.25,.47,r)));
  float polish = smoothstep(.94,1.04,r+.045*(fleck-.5))*(.30+.45*fleck+.17*millNoise(p*11.));
  float scoring = smoothstep(.84,.98,sin(length(p)*223.+1.6*fleck))*.055*smoothstep(.34,.62,pits);
  vec3 tarnish = diffuseColor.rgb * mix(vec3(.38,.23,.12),vec3(1.08,.94,.76),pits);
  tarnish = mix(tarnish,vec3(.036,.103,.084)*(.44+fleck),patina*.88);
  diffuseColor.rgb = mix(tarnish,vec3(.68,.41,.19),polish*.56+scoring);
  roughnessFactor = mix(.54+.36*patina,.29,polish);
`;

const SHEET = {
  size: [1, 1, 24, 24],
    vertexShader: `
      uniform float clock;
      varying vec2 sheet;
      void main(){
        float t=1.-uv.y;
        float x=-3.34+.81*uv.x;
        float fall=3.62-sqrt(3.04*3.04-(x+.36)*(x+.36));
        float wobble=sin(uv.x*17.+t*8.-clock*5.)*.024*t;
        sheet=vec2(uv.x,t);
        vec3 p=vec3(x+wobble,6.987-fall*t*t,-2.31+.21*t+wobble);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader: NOISE + `
      uniform float clock;
      varying vec2 sheet;
      void main(){
        float t=sheet.y;
        vec2 p=vec2(sheet.x,t-clock*.98);
        float swell=millNoise(p*vec2(6.,4.));
        float streak=millNoise(p*vec2(31.,5.)+swell);
        float glint=millNoise(p*vec2(60.,18.)+2.*swell);
        float edge=min(sheet.x,1.-sheet.x);
        float foam=smoothstep(.72,1.04,t+.19*glint)+.45*smoothstep(.64,.91,streak);
        vec3 c=mix(vec3(.018,.056,.063),vec3(.21,.38,.41),.63*streak+.37*swell);
        c=mix(c,vec3(.45,.65,.65),min(1.,foam)*glint);
        float alpha=smoothstep(.0,.1,edge+.08*(swell-.5))*(.26+.31*streak+.21*glint);
        gl_FragColor=vec4(c,alpha*(1.-smoothstep(.88,1.,t)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
} as const;

export function weatherGear(group: Group, pitch: number): MeshStandardMaterial[] {
  const owned: MeshStandardMaterial[] = [];
  group.updateWorldMatrix(true, true);
  const inverse = new Matrix4().copy(group.matrixWorld).invert();
  group.traverse((part: Object3D): void => {
    if (!(part instanceof Mesh)) return;
    const source: unknown = part.material;
    if (!(source instanceof MeshStandardMaterial)) return;
    const local = new Matrix4().multiplyMatrices(inverse, part.matrixWorld);
    const mat = source.clone();
    mat.customProgramCacheKey = (): string => source.customProgramCacheKey() + '-mill-wear';
    mat.onBeforeCompile = (shader, renderer): void => {
      source.onBeforeCompile(shader, renderer);
      shader.uniforms.millLocal = { value: local };
      shader.uniforms.millPitch = { value: pitch };
      shader.vertexShader = 'uniform mat4 millLocal; varying vec3 vMillLocal;\n' + shader.vertexShader.replace('#include <project_vertex>', 'vMillLocal=(millLocal*vec4(position,1.)).xyz;\n#include <project_vertex>');
      shader.fragmentShader = 'uniform float millPitch; varying vec3 vMillLocal;\n' + NOISE + '\n' + shader.fragmentShader.replace('#include <metalnessmap_fragment>', WEAR + '\n#include <metalnessmap_fragment>');
    };
    part.material = mat;
    owned.push(mat);
  });
  return owned;
}

export function spillway(clock: { value: number }): Mesh<PlaneGeometry, ShaderMaterial> {
  const material = new ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { clock },
    vertexShader: SHEET.vertexShader,
    fragmentShader: SHEET.fragmentShader,
  });
  const sheet = new Mesh(new PlaneGeometry(...SHEET.size), material);
  sheet.frustumCulled = false;
  return sheet;
}

const MINERAL_GRAIN = `
  vec3 p = vGrain * 167.;
  float grit = millNoise(p.xy + p.z * vec2(.31,.76));
  float seam = millNoise(p.zy * .38 + p.x * .12);
  float sky = smoothstep(-.64,.92,dot(inverseTransformDirection(normal,viewMatrix),normalize(vec3(-.42,1.,.22))));
  diffuseColor.rgb *= (.19+.85*sky)*(.43+.72*grit+.39*seam);
`;

const BOARD_GRAIN = `
  vec2 p = vGrain.xz;
  float warp = millNoise(p*vec2(8.,3.));
  float grain = millNoise(vec2(p.x*182.+warp*3.,p.y*6.));
  float stain = millNoise(p*vec2(15.,4.));
  diffuseColor.rgb *= .32+.78*grain+.42*stain;
`;

export function bakedFinish(surface: 'mineral' | 'timber'): MeshStandardMaterial {
  const stone = surface === 'mineral';
  const material = new MeshStandardMaterial({ color: stone ? 0xffffff : 0xad7c53, vertexColors: true, roughness: stone ? 0.84 : 0.88, metalness: stone ? 0.08 : 0 });
  material.customProgramCacheKey = (): string => 'crusher-' + surface;
  material.onBeforeCompile = (shader): void => {
    shader.vertexShader = 'varying vec3 vGrain;\n' + shader.vertexShader.replace('#include <begin_vertex>', 'vGrain=position;\n#include <begin_vertex>');
    shader.fragmentShader = 'varying vec3 vGrain;\n' + NOISE + '\n' + shader.fragmentShader.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + (stone ? MINERAL_GRAIN : BOARD_GRAIN));
  };
  return material;
}
