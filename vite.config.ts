import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'path';
import { defineConfig } from 'vite';

/**
 * Files under `public/` that stay in the repository but never ship in `dist/`:
 * disposable comparison/audit fixtures, plus source artwork that nothing at
 * runtime references — the approved two-gladiator source PNG (3,230,559 bytes;
 * the icon generator reads the SVG master, and a test pins that it never reads
 * this file) and that SVG master itself. `src/utils/assetPayload.test.ts`
 * reads this list and excludes these paths from the shipping-payload pin, so
 * the list and the pin cannot drift apart.
 */
const DEV_ONLY_PUBLIC_FILES = [
  '_workspace_dist_horse_weak.glb',
  '_workspace_dist_horse_better.glb',
  '_workspace_dist_horse_great.glb',
  '_workspace_chariot.glb',
  'colosseum-loading-assets.zip',
  'assets/aistudio/file_00000000445881f587bb682b9f8ef1bb_a38986d0.png',
  'icons/icon-source.svg',
] as const;

/** Keep non-shipping public files available to development, not shipping builds. */
function pruneDevOnlyPublicFiles() {
  return {
    name: 'sand-and-steel:prune-dev-only-public-files',
    apply: 'build' as const,
    closeBundle() {
      const outDir = path.resolve(import.meta.dirname, 'dist');
      for (const file of DEV_ONLY_PUBLIC_FILES) {
        const emitted = path.join(outDir, file);
        if (fs.existsSync(emitted)) fs.rmSync(emitted);
      }
    },
  };
}

const largeChunkCompositionReport: import('vite').Plugin = {
  name: 'large-chunk-composition-report',
  apply: 'build',
  generateBundle(_options, bundle) {
    for (const item of Object.values(bundle)) {
      if (item.type !== 'chunk' || item.code.length < 450 * 1024) continue;
      const largestModules = Object.entries(item.modules)
        .map(([id, module]) => ({
          module: id.replace(`${process.cwd()}/`, ''),
          renderedBytes: module.renderedLength,
          originalBytes: module.originalLength,
        }))
        .sort((a, b) => b.renderedBytes - a.renderedBytes)
        .slice(0, 30);
      console.info(`[bundle-composition] ${item.fileName} (${item.code.length} bytes): ${JSON.stringify(largestModules)}`);
    }
  },
};

export default defineConfig(() => {
  return {
    plugins: [tailwindcss(), react(), largeChunkCompositionReport, pruneDevOnlyPublicFiles()],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
      dedupe: ['react', 'react-dom', 'three'],
    },
    optimizeDeps: {
      include: [
        'react',
        'react-dom',
        'react-dom/client',
        'react/jsx-runtime',
        'react/jsx-dev-runtime',
        '@react-three/fiber',
        '@react-three/drei',
        'three',
        'three-stdlib',
        'three/examples/jsm/utils/BufferGeometryUtils.js',
        'three/examples/jsm/utils/SkeletonUtils.js',
        'lucide-react',
        'canvas-confetti',
        'firebase/app',
        'firebase/auth',
      ],
    },
    build: {
      // Explicit, so a Vite default change cannot silently un-minify the
      // shipping bundle or start emitting sourcemaps into the AAB. These are
      // the current defaults; the only behaviour change is skipping the
      // gzip-size report (build time/log noise — the composition report
      // above already covers chunk auditing). Code-splitting stays with the
      // React.lazy scene/tab boundaries; no manualChunks vendor split, which
      // would not reduce total bytes and is pinned against by
      // phase3CodeSplitting.test.ts.
      minify: 'esbuild',
      cssMinify: 'esbuild',
      sourcemap: false,
      reportCompressedSize: false,
    },
    server: {
      port: 3000,
      host: '0.0.0.0',
      allowedHosts: true,
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
