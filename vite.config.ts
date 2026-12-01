import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const BUILD_TIME = new Date().toISOString();
const SITE_BASE = '/outdoor-race-hub/';

/**
 * meta.json の daily_hero.image から seasonalBg.ts と完全一致する背景画像URLを組み立て、
 * index.html の <head> に preload タグを注入するプラグイン
 */
function injectDailyHeroPreload(): Plugin {
  return {
    name: 'inject-daily-hero-preload',
    transformIndexHtml(html) {
      try {
        const metaPath = path.resolve('src/data/meta.json');
        if (!fs.existsSync(metaPath)) return html;
        const meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8')) as {
          daily_hero?: {
            image?: string;
            updated_at?: string;
            date?: string;
          };
        };
        const imgPath = meta.daily_hero?.image;
        if (!imgPath) return html;
        const cleanPath = imgPath.replace(/^\/+/, '');
        const ver = meta.daily_hero?.updated_at || meta.daily_hero?.date || '';
        const versionSuffix = ver ? `?v=${encodeURIComponent(ver)}` : '';
        const href = `${SITE_BASE}${cleanPath}${versionSuffix}`;
        return {
          html,
          tags: [
            {
              tag: 'link',
              attrs: {
                rel: 'preload',
                as: 'image',
                href,
                fetchpriority: 'high',
              },
              injectTo: 'head',
            },
          ],
        };
      } catch {
        return html;
      }
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    react(),
    injectDailyHeroPreload(),
    {
      name: 'emit-version-json',
      writeBundle(options) {
        const outDir = options?.dir || 'dist';
        fs.mkdirSync(outDir, { recursive: true });
        fs.writeFileSync(
          path.join(outDir, 'version.json'),
          JSON.stringify({ buildTime: BUILD_TIME }, null, 2) + '\n',
          'utf-8'
        );
      },
    },
  ],
  base: SITE_BASE,
  define: {
    __BUILD_TIME__: JSON.stringify(BUILD_TIME),
  },
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/leaflet')) {
            return 'vendor-leaflet';
          }
          if (id.includes('node_modules/lucide-react')) {
            return 'vendor-icons';
          }
        },
      },
    },
  },
});
