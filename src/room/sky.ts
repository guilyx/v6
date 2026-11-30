import * as THREE from "three";
import { rng } from "./toon";

// Outside the window: an anime night sky (flat two-tone clouds, a big moon), Abu Dhabi ten floors down,
// lit windows, traffic, and red lights on the towers. Colours are written in sRGB and linearised in the shader.

const NOISE = /* glsl */ `
float hash3(vec3 p){ p = fract(p*0.3183099 + .1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float vnoise(vec3 x){
  vec3 i = floor(x); vec3 f = fract(x); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(hash3(i+vec3(0,0,0)),hash3(i+vec3(1,0,0)),f.x), mix(hash3(i+vec3(0,1,0)),hash3(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash3(i+vec3(0,0,1)),hash3(i+vec3(1,0,1)),f.x), mix(hash3(i+vec3(0,1,1)),hash3(i+vec3(1,1,1)),f.x),f.y), f.z);
}
float fbm(vec3 p){ float a = 0.5, s = 0.0; for (int i=0;i<5;i++){ s += a*vnoise(p); p = p*2.03 + 1.7; a *= 0.5; } return s; }
`;

export const GROUND_Y = -30;
const MOON_AZ = 0.125;
const MOON_EL = 0.135;
export const MOON_DIR = new THREE.Vector3(Math.sin(MOON_AZ) * Math.cos(MOON_EL), Math.sin(MOON_EL), -Math.cos(MOON_AZ) * Math.cos(MOON_EL));

export interface Outside {
  group: THREE.Group;
  update(t: number): void;
}

export function buildOutside(): Outside {
  const group = new THREE.Group();
  const uniforms = { uTime: { value: 0 } };

  // ── Sky ──
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(900, 48, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { ...uniforms, uMoon: { value: MOON_DIR } },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vDir; uniform float uTime; uniform vec3 uMoon;
        ${NOISE}
        void main(){
          vec3 d = normalize(vDir);
          float h = d.y;
          vec3 zen = vec3(0.035,0.045,0.16);
          vec3 mid = vec3(0.10,0.12,0.38);
          vec3 hor = vec3(0.36,0.20,0.50);
          vec3 glow = vec3(0.98,0.52,0.50);
          vec3 col = mix(hor, mid, smoothstep(0.0, 0.22, h));
          col = mix(col, zen, smoothstep(0.22, 0.8, h));
          col = mix(glow, col, smoothstep(-0.03, 0.11, h));
          // stars, only well above the city's glow
          vec3 sp = d * 260.0; vec3 cell = floor(sp); float r = hash3(cell);
          if (r > 0.982) {
            vec3 c = fract(sp) - 0.5;
            float s = smoothstep(0.16, 0.0, length(c)) * smoothstep(0.05, 0.2, h);
            col += vec3(0.85,0.9,1.0) * s * (0.55 + 0.45*sin(uTime*1.7 + r*90.0));
          }
          // clouds: flat bands, a dark body with a lit edge on the moon side
          vec3 q = vec3(d.x*2.6 + uTime*0.003, d.y*11.0, d.z*2.6);
          float c = fbm(q);
          float band = smoothstep(0.03, 0.09, h) * smoothstep(0.42, 0.2, h);
          float edge = smoothstep(0.56, 0.575, c) * band;
          float body = smoothstep(0.6, 0.615, fbm(q + vec3(0.04,-0.05,0.0))) * band;
          float moonSide = 0.5 + 0.5*dot(normalize(d - uMoon*0.6), -uMoon);
          col = mix(col, mix(vec3(0.42,0.36,0.72), vec3(0.85,0.72,0.95), smoothstep(0.85, 1.0, 1.0 - distance(d, uMoon))), edge);
          col = mix(col, vec3(0.15,0.13,0.36) * (0.9 + 0.2*moonSide), body);
          // the moon, and its halo
          float m = dot(d, uMoon);
          float disc = smoothstep(0.99955, 0.99966, m);
          float crater = fbm(d*160.0);
          col += vec3(0.55,0.6,1.0) * (pow(max(m,0.0), 2500.0) * 0.35 + pow(max(m,0.0), 120.0) * 0.12);
          col = mix(col, vec3(1.0,0.97,0.9) * (0.97 - 0.16*smoothstep(0.45,0.7,crater)), disc);
          gl_FragColor = vec4(pow(col, vec3(2.2)), 1.0);
        }
      `,
    }),
  );
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  group.add(sky);

  // ── City ──
  const r = rng(6);
  const towers: { x: number; z: number; w: number; d: number; h: number }[] = [];
  // the near band, below us
  for (let i = 0; i < 170; i++) {
    const x = -200 + r() * 360;
    const z = -48 - r() * 95;
    towers.push({ x, z, w: 8 + r() * 16, d: 8 + r() * 16, h: 6 + r() * r() * 34 });
  }
  // the far shore: towers
  for (let i = 0; i < 110; i++) {
    const x = -330 + r() * 520;
    const z = -270 - r() * 120;
    const tall = r() < 0.14;
    let h = tall ? 70 + r() * 40 : 16 + r() * 34;
    // keep the moon's corner of the sky clear
    if (Math.abs(Math.atan2(x, -(z - 2.4)) - MOON_AZ) < 0.1) h = Math.min(h, 34);
    towers.push({ x, z, w: 12 + r() * 18, d: 12 + r() * 18, h });
  }
  const geo = new THREE.BoxGeometry(1, 1, 1);
  geo.translate(0, 0.5, 0);
  const city = new THREE.InstancedMesh(
    geo,
    new THREE.ShaderMaterial({
      uniforms: { ...uniforms, uGround: { value: GROUND_Y }, uFog: { value: new THREE.Color(0.36, 0.2, 0.5) } },
      vertexShader: /* glsl */ `
        attribute float aSeed;
        varying vec3 vW; varying vec3 vN; varying float vSeed; varying float vTop;
        void main(){
          vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vW = w.xyz;
          vN = normalize((instanceMatrix * vec4(normal, 0.0)).xyz);
          vSeed = aSeed;
          vTop = (instanceMatrix * vec4(0.0, 1.0, 0.0, 1.0)).y;
          gl_Position = projectionMatrix * viewMatrix * w;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vW; varying vec3 vN; varying float vSeed; varying float vTop;
        uniform float uTime; uniform float uGround; uniform vec3 uFog;
        ${NOISE}
        void main(){
          vec2 f = abs(vN.x) > 0.5 ? vec2(vW.z, vW.y) : vec2(vW.x, vW.y);
          f.y -= uGround;
          vec2 cell = vec2(2.6, 3.4);
          vec2 id = floor(f / cell); vec2 uv = fract(f / cell);
          float win = step(0.2, uv.x) * step(uv.x, 0.8) * step(0.28, uv.y) * step(uv.y, 0.72);
          // which face: rounded, because an interpolated normal sits right on the integer
          float face = floor(vN.x * 3.0 + vN.z * 7.0 + 0.5);
          float h = hash3(vec3(id, vSeed * 97.0 + face));
          // windows smaller than a couple of pixels fade to their average instead of shimmering
          vec2 fw = fwidth(f / cell);
          float detail = clamp(1.6 - max(fw.x, fw.y) * 3.0, 0.0, 1.0);
          float floorLit = hash3(vec3(0.0, id.y, vSeed * 31.0));
          float lit = step(0.56 + 0.3*floorLit, h) * win;
          // a few windows change their mind every few seconds
          float blink = step(0.985, hash3(vec3(id, floor(uTime*0.25 + vSeed*10.0))));
          lit = abs(lit - blink * win);
          vec3 wc = mix(vec3(1.0,0.80,0.48), vec3(0.62,0.9,1.0), step(0.68, fract(h*7.13)));
          wc = mix(wc, vec3(1.0,0.48,0.78), step(0.965, fract(h*3.71)));
          vec3 base = vec3(0.09,0.10,0.26);
          base *= abs(vN.z) > 0.5 ? 1.0 : 0.62;
          // a lit crown on the tall ones
          float crown = step(vTop - 2.2, vW.y) * step(68.0, vTop - uGround) * (1.0 - step(0.5, vN.y));
          vec3 col = base + mix(vec3(1.0,0.8,0.55) * 0.09, wc * lit * 0.78, detail) + vec3(0.6,0.85,1.0) * crown * 0.7;
          col = mix(col, base * 0.7, step(0.5, vN.y));
          float dist = length(vW.xz - cameraPosition.xz);
          col = mix(col, uFog, (1.0 - exp(-dist * 0.0032)) * 0.82);
          gl_FragColor = vec4(pow(col, vec3(2.2)), 1.0);
        }
      `,
    }),
    towers.length,
  );
  const seeds = new Float32Array(towers.length);
  const m = new THREE.Matrix4();
  towers.forEach((t, i) => {
    m.compose(new THREE.Vector3(t.x, GROUND_Y, t.z), new THREE.Quaternion(), new THREE.Vector3(t.w, t.h, t.d));
    city.setMatrixAt(i, m);
    seeds[i] = r();
  });
  geo.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seeds, 1));
  city.frustumCulled = false;
  group.add(city);

  // ── Ground and the water beyond it ──
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(2400, 2400),
    new THREE.ShaderMaterial({
      uniforms: { ...uniforms, uMoon: { value: MOON_DIR }, uFog: { value: new THREE.Color(0.36, 0.2, 0.5) } },
      vertexShader: /* glsl */ `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `
        varying vec3 vW; uniform float uTime; uniform vec3 uMoon; uniform vec3 uFog;
        ${NOISE}
        void main(){
          float water = smoothstep(-150.0, -160.0, vW.z) * smoothstep(-268.0, -262.0, vW.z);
          // streets: a glowing grid on dark blocks
          vec2 g = abs(fract(vW.xz / vec2(34.0, 28.0)) - 0.5);
          float street = smoothstep(0.47, 0.49, max(g.x, g.y));
          vec3 land = vec3(0.05,0.05,0.13) + vec3(1.0,0.62,0.3) * street * 0.55;
          // water: dark, with the moon's path and some glitter
          vec3 wcol = vec3(0.04,0.05,0.16);
          float path = exp(-pow((vW.x - cameraPosition.x + (vW.z - cameraPosition.z) * uMoon.x / uMoon.z) * 0.045, 2.0));
          float glit = step(0.82, vnoise(vec3(vW.x*0.35, vW.z*2.2, uTime*0.6)));
          wcol += vec3(0.75,0.78,1.0) * path * glit * 0.9;
          wcol += vec3(1.0,0.7,0.5) * step(0.93, vnoise(vec3(vW.x*0.18, vW.z*3.0, uTime*0.4))) * 0.25;
          vec3 col = mix(land, wcol, water);
          float dist = length(vW.xz - cameraPosition.xz);
          col = mix(col, uFog, (1.0 - exp(-dist * 0.0032)) * 0.82);
          gl_FragColor = vec4(pow(col, vec3(2.2)), 1.0);
        }
      `,
    }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = GROUND_Y;
  group.add(ground);

  // ── Traffic: head and tail lights on three roads ──
  const N_CARS = 260;
  const cpos = new Float32Array(N_CARS * 3);
  const cdat = new Float32Array(N_CARS * 2);
  const roads = [-52, -80, -110, -140];
  for (let i = 0; i < N_CARS; i++) {
    const road = roads[i % roads.length];
    const dir = i % 2 ? 1 : -1;
    cpos[i * 3] = -300 + r() * 600;
    cpos[i * 3 + 1] = GROUND_Y + 0.6;
    cpos[i * 3 + 2] = road + dir * 1.6;
    cdat[i * 2] = dir * (9 + r() * 7);
    cdat[i * 2 + 1] = dir;
  }
  const cg = new THREE.BufferGeometry();
  cg.setAttribute("position", new THREE.BufferAttribute(cpos, 3));
  cg.setAttribute("aDat", new THREE.BufferAttribute(cdat, 2));
  const cars = new THREE.Points(
    cg,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms,
      vertexShader: /* glsl */ `
        attribute vec2 aDat; uniform float uTime; varying vec3 vC;
        void main(){
          vec3 p = position; p.x = mod(p.x + 300.0 + aDat.x * uTime, 600.0) - 300.0;
          vC = aDat.y > 0.0 ? vec3(1.0,0.95,0.8) : vec3(1.0,0.2,0.15);
          vec4 mv = modelViewMatrix * vec4(p,1.0);
          gl_PointSize = clamp(260.0 / -mv.z, 1.5, 4.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `varying vec3 vC; void main(){ float d = length(gl_PointCoord-0.5); if (d>0.5) discard; gl_FragColor = vec4(vC * 2.2 * (1.0 - d*1.6), 1.0); }`,
    }),
  );
  cars.frustumCulled = false;
  group.add(cars);

  // ── Red lights on the tall towers ──
  const tall = towers.filter((t) => t.h > 60);
  const apos = new Float32Array(tall.length * 3);
  const aph = new Float32Array(tall.length);
  tall.forEach((t, i) => {
    apos.set([t.x, GROUND_Y + t.h + 1.2, t.z], i * 3);
    aph[i] = r() * 6.28;
  });
  const ag = new THREE.BufferGeometry();
  ag.setAttribute("position", new THREE.BufferAttribute(apos, 3));
  ag.setAttribute("aPh", new THREE.BufferAttribute(aph, 1));
  const aviation = new THREE.Points(
    ag,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms,
      vertexShader: /* glsl */ `
        attribute float aPh; uniform float uTime; varying float vA;
        void main(){ vA = step(0.55, 0.5 + 0.5*sin(uTime*2.2 + aPh)); vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = clamp(900.0 / -mv.z, 2.0, 6.0); gl_Position = projectionMatrix * mv; }
      `,
      fragmentShader: /* glsl */ `varying float vA; void main(){ float d = length(gl_PointCoord-0.5); if (d>0.5) discard; gl_FragColor = vec4(vec3(2.6,0.25,0.18) * vA * (1.0-d*1.8), 1.0); }`,
    }),
  );
  aviation.frustumCulled = false;
  group.add(aviation);

  return {
    group,
    update(t: number) {
      uniforms.uTime.value = t;
    },
  };
}
