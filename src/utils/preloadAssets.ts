export const CORE_3D_ASSETS = ['/models/arena_roman.glb'] as const;
export type Core3DAssetPath = typeof CORE_3D_ASSETS[number];
export const PRELOAD_STAGES = { 1: CORE_3D_ASSETS, 2: CORE_3D_ASSETS } as const;
export type PreloadStage = keyof typeof PRELOAD_STAGES;

// COMPRESSION-1A-0: preloads go through the gameGLTF wrapper so they carry
// the same decoder contract as hook loads (Draco off, meshopt on). The
// wrapper is dynamically imported, keeping the drei 3D runtime out of the
// initial application chunk exactly as the direct drei import did.
type GameGLTFPreloadModule = { preloadGameGLTF: (assetPath: string) => void };
type GameGLTFLoader = () => Promise<GameGLTFPreloadModule>;
const loadGameGLTF: GameGLTFLoader = () => import('./gameGLTF');
const triggered: Record<PreloadStage, boolean> = { 1: false, 2: false };

/** Load the GLTF wrapper only when a preload is requested, keeping its 3D runtime out of the initial application chunk. */
export function preloadAssetsForStage(stage: PreloadStage, loadModule: GameGLTFLoader = loadGameGLTF): void {
  if (triggered[stage]) return;
  triggered[stage] = true;
  void loadModule()
    .then(({ preloadGameGLTF }) => {
      for (const assetPath of PRELOAD_STAGES[stage]) preloadGameGLTF(assetPath);
    })
    .catch((err: unknown) => {
      // Permit a later title/tap event to retry after transient chunk or asset failures.
      triggered[stage] = false;
      console.warn('[AssetPreloader] Warning during 3D asset preloading:', err);
    });
}
export function preloadTitleStage(): void { preloadAssetsForStage(1); }
export function preloadTapStage(): void { preloadAssetsForStage(2); }
export function hasTriggeredPreload(): boolean { return triggered[1] || triggered[2]; }
