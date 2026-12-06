import { useGLTF } from '@react-three/drei';

/**
 * COMPRESSION-1A-0 — the one runtime decoder contract for every GLB load.
 *
 * Drei's `useGLTF` defaults register BOTH decoders: three-stdlib's bundled
 * MeshoptDecoder (what our meshopt-encoded assets need, no network fetch)
 * and a DRACOLoader whose default decoder path points at Google's CDN.
 * No shipped GLB uses Draco, so that path was latent — but one accidental
 * Draco asset would have made an offline commercial app fetch a decoder
 * from a CDN, and the meshopt contract existed only as a library default
 * a drei upgrade could change silently.
 *
 * Every model load and preload in the game goes through this wrapper,
 * which always passes `useDraco=false, useMeshopt=true`. Because hook and
 * preload always agree on decoder options, drei's URL-keyed cache can
 * never serve a preload-decoded entry to a differently-configured hook.
 * Paths pass through byte-identical; this wrapper states the decoder
 * contract and nothing else. It is also the future KTX2 seam: if KTX2
 * ever earns its place, `extendLoader` is added here, in exactly one file.
 *
 * The fence test (`gameGLTF.test.ts`) asserts no other file in `src/`
 * imports `useGLTF` from drei.
 */
export function useGameGLTF(path: string) {
  return useGLTF(path, false, true);
}

export function preloadGameGLTF(path: string): void {
  useGLTF.preload(path, false, true);
}

export function clearGameGLTF(path: string): void {
  useGLTF.clear(path);
}
