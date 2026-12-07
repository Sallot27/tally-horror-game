import * as THREE from 'three';

/** Uniforms shared by every shader that reacts to the flashlight (UV ink, dust, beam). */
export const FL = {
  lightPos: { value: new THREE.Vector3() },
  lightDir: { value: new THREE.Vector3(0, 0, -1) },
  cosO: { value: Math.cos(0.5) },
  cosI: { value: Math.cos(0.5 * 0.4) },
  inten: { value: 0 },
  uvOn: { value: 0 },
  lightCol: { value: new THREE.Color(1, 0.9, 0.76) },
  time: { value: 0 },
  camPos: { value: new THREE.Vector3() },
  moonPos: { value: new THREE.Vector3() },
  moonDir: { value: new THREE.Vector3(0, -1, 0) },
  moonInt: { value: 1 },
  warmPos: { value: new THREE.Vector3(21.5, 5, 20) },
  warmInt: { value: 0 },
};

const CONE = /* glsl */ `
uniform vec3 lightPos; uniform vec3 lightDir; uniform float cosO; uniform float cosI; uniform float inten;
float beam(vec3 p){ vec3 d = p - lightPos; float dist = length(d); return smoothstep(cosO, cosI, dot(d / dist, lightDir)) * inten / (1.0 + dist * dist * 0.08); }
`;

/** Ink that only shows under the violet bulb, inside the beam */
export function inkMaterial(map: THREE.Texture) {
  return new THREE.ShaderMaterial({
    uniforms: { map: { value: map }, lightPos: FL.lightPos, lightDir: FL.lightDir, cosO: FL.cosO, cosI: FL.cosI, inten: FL.inten, uvOn: FL.uvOn },
    vertexShader: `varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: CONE + `uniform sampler2D map; uniform float uvOn; varying vec2 vUv; varying vec3 vW;
      void main(){ vec4 t = texture2D(map, vUv); float k = beam(vW) * uvOn; float a = t.a * clamp(k * 1.6, 0.0, 1.0); if (a < 0.004) discard; gl_FragColor = vec4(vec3(0.62, 0.46, 1.0) * (1.2 + k * 2.0), a); }`,
    transparent: true, depthWrite: false,
  });
}

/** Faint volumetric cone attached to the flashlight */
export function beamMaterial(len: number) {
  return new THREE.ShaderMaterial({
    uniforms: { lightCol: FL.lightCol, inten: FL.inten, len: { value: len }, time: FL.time },
    vertexShader: `uniform float len; varying float vT; varying vec3 vN; varying vec3 vV; varying vec3 vL;
      void main(){ vT = clamp(-position.z / len, 0.0, 1.0); vL = position; vec4 w = modelMatrix * vec4(position,1.0); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform vec3 lightCol; uniform float inten; uniform float time; varying float vT; varying vec3 vN; varying vec3 vV; varying vec3 vL;
      void main(){ float f = abs(dot(normalize(vN), normalize(vV)));
        float n = 0.75 + 0.25 * sin(vL.z * 3.0 + time * 0.7 + sin(vL.x * 9.0 + time) * 2.0);
        float a = pow(f, 2.0) * pow(1.0 - vT, 2.4) * smoothstep(0.0, 0.05, vT) * inten * 0.045 * n;
        gl_FragColor = vec4(lightCol, a); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
}

/** Dust motes that wrap around the camera and glow only where light hits them */
export function dustPoints(count = 1800) {
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3), seed = new Float32Array(count);
  for (let i = 0; i < count; i++) { pos[i * 3] = Math.random() * 10; pos[i * 3 + 1] = Math.random() * 3; pos[i * 3 + 2] = Math.random() * 10; seed[i] = Math.random(); }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  const m = new THREE.ShaderMaterial({
    uniforms: { ...FL },
    vertexShader: CONE + `uniform float time; uniform vec3 camPos; uniform vec3 lightCol; uniform vec3 moonPos; uniform vec3 moonDir; uniform float moonInt; uniform vec3 warmPos; uniform float warmInt;
      attribute float seed; varying vec3 vC;
      void main(){ vec3 p = position; vec3 box = vec3(10.0, 3.0, 10.0);
        p.x += sin(time * 0.13 + seed * 6.28) * 0.4 + time * 0.025;
        p.y += time * (0.008 + seed * 0.015) + sin(time * 0.2 + seed * 10.0) * 0.1;
        p.z += cos(time * 0.11 + seed * 3.1) * 0.4;
        p.x = camPos.x + mod(p.x - camPos.x + 5.0, 10.0) - 5.0;
        p.z = camPos.z + mod(p.z - camPos.z + 5.0, 10.0) - 5.0;
        p.y = mod(p.y, 3.0);
        float k = beam(p) * smoothstep(0.2, 0.7, distance(p, lightPos)) * 1.4;
        vec3 dm = p - moonPos; float dl = length(dm);
        float km = smoothstep(0.82, 0.95, dot(dm / dl, moonDir)) * moonInt / (1.0 + dl * dl * 0.4);
        vec3 dw = p - warmPos; float kw = warmInt / (1.0 + dot(dw, dw) * 0.06);
        vC = lightCol * k + vec3(0.55, 0.65, 0.85) * km * 0.6 + vec3(1.0, 0.78, 0.55) * kw;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = clamp((0.0025 + seed * 0.003) * 850.0 / -mv.z, 1.0, 6.0);
        gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying vec3 vC; void main(){ vec2 c = gl_PointCoord - 0.5; float a = smoothstep(0.5, 0.0, length(c)); gl_FragColor = vec4(vC * a, 1.0); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const pts = new THREE.Points(g, m);
  pts.frustumCulled = false;
  return pts;
}
