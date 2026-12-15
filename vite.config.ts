import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// mode 'desktop' (npm run build:desktop) — сборка для приложения Windows (Electron):
// в папку dist-desktop и без service worker — обновления там приходят вместе с приложением.
export default defineConfig(({ mode }) => {
  const desktop = mode === 'desktop';
  return {
    build: desktop ? { outDir: 'dist-desktop' } : {},
    plugins: [
      react(),
      VitePWA({
        disable: desktop,
        registerType: 'autoUpdate',
        includeAssets: ['icon.svg', 'apple-touch-icon.png'],
        manifest: {
          name: 'Kcalm',
          short_name: 'Kcalm',
          description: 'Подсчёт калорий и БЖУ',
          lang: 'ru',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          background_color: '#F1F3F6',
          theme_color: '#F1F3F6',
          icons: [
            { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
            { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
            { src: 'pwa-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          // wasm — распознавание штрих-кодов (zxing), чтобы сканер работал без интернета;
          // webp и txt — картинки продуктов (public/food) и список их авторов
          globPatterns: ['**/*.{js,css,html,svg,png,webp,txt,webmanifest,wasm}'],
          maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
          globIgnores: ['desktop-auth.html'],
          // страница возврата для приложения Windows всегда берётся с сервера, а не из кэша
          navigateFallbackDenylist: [/^\/desktop-auth/],
          // фото упаковок из Open Food Facts: скачиваются один раз и дальше берутся из кэша
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/images\.openfoodfacts\.(org|net)\/images\/products\//,
              handler: 'CacheFirst',
              options: {
                cacheName: 'off-images',
                expiration: { maxEntries: 300, maxAgeSeconds: 90 * 24 * 60 * 60 },
                cacheableResponse: { statuses: [200] },
              },
            },
          ],
        },
      }),
    ],
  };
});
