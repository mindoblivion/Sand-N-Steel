/**
 * START-1 — the startup asset registry.
 *
 * ONE list of the files the boot/title path depends on, so the "missing title art"
 * class of defect — a startup asset referenced by URL but never shipped — fails loudly
 * in a build instead of showing up as a blank title on a device. `scripts/startupAssetCheck.ts`
 * verifies this list against `public/`, against `dist/` after a build, and against the
 * URLs the sources actually reference; `src/utils/start1.test.ts` pins it.
 *
 * The title backdrop pair is the one piece of CSS the title and the boot shell share:
 * the `.title-backdrop` rule in `index.html` (which is the only stylesheet available
 * before the bundle loads) declares the WebP first and the PNG as the fallback, and
 * `TitleScreen` wears the same class. Both URLs live here so the check has one source
 * of truth for what "the title art" means.
 */

/** The class `index.html` defines and `TitleScreen` wears for the shared backdrop. */
export const TITLE_BACKDROP_CLASS = 'title-backdrop';

/** The title backdrop's primary format (see the `.title-backdrop` rule in index.html). */
export const TITLE_BACKDROP_WEBP = '/title_screen.webp';

/** The title backdrop's fallback format, for a browser without WebP support. */
export const TITLE_BACKDROP_PNG = '/title_screen.png';

/** The class `index.html` defines for the shared Colosseum loading backdrop. */
export const COLOSSEUM_LOADING_CLASS = 'colosseum-loading-backdrop';

/** The Colosseum loading backdrop's primary format. */
export const COLOSSEUM_LOADING_WEBP = '/colosseum_loading.webp';

/** The Colosseum loading backdrop's fallback format. */
export const COLOSSEUM_LOADING_PNG = '/colosseum_loading.png';

/**
 * Every asset the boot → title sequence references, as the app serves it: the title
 * backdrop in both formats, the Colosseum loading artwork in both formats, the
 * installable-app metadata the boot path honours (the manifest and the icons it lists),
 * the designed offline page the service worker shell falls back to, and the
 * self-hosted font stylesheet + WOFF2 subsets index.html loads (FONTSOURCE-1).
 */
export const STARTUP_ASSETS: readonly string[] = [
  TITLE_BACKDROP_WEBP,
  TITLE_BACKDROP_PNG,
  COLOSSEUM_LOADING_WEBP,
  COLOSSEUM_LOADING_PNG,
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
  '/icons/apple-touch-icon.png',
  '/offline.html',
  '/fonts/fonts.css',
  '/fonts/cinzel-latin-600-normal.woff2',
  '/fonts/cinzel-latin-ext-600-normal.woff2',
  '/fonts/cinzel-latin-800-normal.woff2',
  '/fonts/cinzel-latin-ext-800-normal.woff2',
  '/fonts/cinzel-latin-900-normal.woff2',
  '/fonts/cinzel-latin-ext-900-normal.woff2',
  '/fonts/rajdhani-latin-500-normal.woff2',
  '/fonts/rajdhani-latin-ext-500-normal.woff2',
  '/fonts/rajdhani-latin-600-normal.woff2',
  '/fonts/rajdhani-latin-ext-600-normal.woff2',
  '/fonts/rajdhani-latin-700-normal.woff2',
  '/fonts/rajdhani-latin-ext-700-normal.woff2',
];

/** Documents, not files: the service worker's shell list also names these two. */
export const SHELL_DOCUMENTS: readonly string[] = ['/', '/index.html', '/manifest.webmanifest'];

/**
 * The public-path → repository-path mapping the check uses. A URL is served from a file
 * of the same name under `public/` and lands under `dist/` in a build.
 */
export function assetRepoPath(url: string): string {
  return `public${url}`;
}

export function assetDistPath(url: string): string {
  return `dist${url}`;
}
