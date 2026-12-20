import { AdditiveBlending, type Group, Mesh, PlaneGeometry, ShaderMaterial } from 'three';

const GRATE = { x: 2.85, y: 1.8, z: -1.595, width: 1.24, height: 1.31 } as const;
const FIRE = `
varying vec2 pos;
uniform float clock;
float hash(vec2 p){
  vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float noise(vec2 p){
  vec2 f=fract(p),i=floor(p);
  f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
void main(){
  float x=pos.x*2.-1.;
  float y=pos.y;
  vec2 q=vec2(x*3.8,y*2.6-clock*2.9);
  q.x+=.55*sin(q.y+clock)+.8*noise(q*1.6);
  float n=noise(q)*.57+noise(q*2.15)*.28+noise(q*4.4)*.15;
  float edge=1.-smoothstep(.78,1.,abs(x));
  float heat=smoothstep(.04,.63,n*1.1+.45-y*1.03)*edge;
  float shape=1.-smoothstep(.86,1.,y);
  vec3 fire=mix(vec3(.9,.036,.002),vec3(2.4,.93,.065),pow(heat,3.));
  gl_FragColor=vec4(fire,heat*shape);
}`;

export function forgeFire(root: Group): { update(time: number): void; dispose(): void } {
  const clock = { value: 0 };
  const mesh = new Mesh(
    new PlaneGeometry(GRATE.width, GRATE.height),
    new ShaderMaterial({
      uniforms: { clock },
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      vertexShader: 'varying vec2 pos; void main(){pos=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: FIRE,
    }),
  );
  mesh.position.set(GRATE.x, GRATE.y, GRATE.z);
  root.add(mesh);
  return {
    update(time: number): void {
      clock.value = time;
    },
    dispose(): void {
      mesh.geometry.dispose();
      mesh.material.dispose();
    },
  };
}
