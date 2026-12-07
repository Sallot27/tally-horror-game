import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';

/**
 * Asset manifest. Every character/prop renders as a procedural proxy until a rigged
 * .glb/.gltf (PBR: albedo/normal/roughness/ao, Mixamo-compatible skeleton) is dropped in.
 * Set a URL (relative to the built page, or a data: URI) to swap the proxy at load time.
 */
export const ASSETS = {
  figure: '',      // e.g. 'assets/figure.glb'  (idle/walk clips are auto-played if present)
  flashlight: '',  // e.g. 'assets/flashlight.glb' (forward = -Z, ~18cm long)
};

export async function loadOptional(url: string): Promise<GLTF | null> {
  if (!url) return null;
  try { return await new GLTFLoader().loadAsync(url); } catch (e) { console.warn('asset failed, keeping proxy:', url, e); return null; }
}

/** Replace a proxy group's children with a loaded model; returns a mixer when the model has clips. */
export function swapProxy(proxy: THREE.Group, gltf: GLTF, heightMeters?: number) {
  proxy.clear();
  const m = gltf.scene;
  m.traverse((o: any) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  if (heightMeters) {
    const b = new THREE.Box3().setFromObject(m); const h = b.max.y - b.min.y;
    if (h > 0) m.scale.multiplyScalar(heightMeters / h);
  }
  proxy.add(m);
  if (!gltf.animations.length) return null;
  const mixer = new THREE.AnimationMixer(m);
  mixer.clipAction(gltf.animations[0]).play();
  return mixer;
}
