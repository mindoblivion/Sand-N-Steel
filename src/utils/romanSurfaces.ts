import { useEffect, useState } from 'react';
import * as THREE from 'three';
import { assetUrl } from './assetUrl';

/**
 * romanSurfaces.ts — ROMAN-SURFACES (Dec 8 2026): pruned CC0 Poly Haven
 * diffuse+normal WebP sets (docs/license-ledger.md), bundled locally under
 * public/textures/roman/ — no CDN fetch, no new dependency. Total shipped
 * payload is pinned <=2MB by romanSurfaces.test.ts. Loading is async and
 * non-suspending: callers render their existing canvas/colour material until
 * the texture arrives, so a slow or failed fetch degrades to today's look.
 */
export const ROMAN_SURFACE_PATHS = {
  stoneDiffuse: '/textures/roman/stone-diffuse.webp',
  stoneNormal: '/textures/roman/stone-normal.webp',
  marbleDiffuse: '/textures/roman/marble-diffuse.webp',
  marbleNormal: '/textures/roman/marble-normal.webp',
  cobbleDiffuse: '/textures/roman/cobble-diffuse.webp',
  cobbleNormal: '/textures/roman/cobble-normal.webp',
  sandDiffuse: '/textures/roman/sand-diffuse.webp',
  sandNormal: '/textures/roman/sand-normal.webp',
} as const;

const cache = new Map<string, THREE.Texture>();

/** Load (once, cached) a tiled roman surface texture; undefined until ready. */
export function useRomanTexture(
  path: string,
  repeat: readonly [number, number],
  srgb: boolean,
): THREE.Texture | undefined {
  const key = `${path}|${repeat[0]}x${repeat[1]}|${srgb ? 'srgb' : 'lin'}`;
  const [tex, setTex] = useState<THREE.Texture | undefined>(() => cache.get(key));
  // biome-ignore lint/correctness/useExhaustiveDependencies: repeat and srgb are folded into key, which is the dependency.
  useEffect(() => {
    const hit = cache.get(key);
    if (hit) { setTex(hit); return; }
    let live = true;
    new THREE.TextureLoader().load(
      assetUrl(path),
      (t) => {
        t.wrapS = THREE.RepeatWrapping;
        t.wrapT = THREE.RepeatWrapping;
        t.repeat.set(repeat[0], repeat[1]);
        t.anisotropy = 4;
        if (srgb) t.colorSpace = THREE.SRGBColorSpace;
        cache.set(key, t);
        if (live) setTex(t);
      },
      undefined,
      () => { /* keep the caller's fallback material */ },
    );
    return () => { live = false; };
    // repeat/srgb are folded into key
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, path]);
  return tex;
}
