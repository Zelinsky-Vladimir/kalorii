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
          name: 'Калории',
          short_name: 'Калории',
          description: 'Подсчёт калорий и БЖУ',
          lang: 'ru',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          background_color: '#0E1014',
          theme_color: '#0E1014',
          icons: [
            { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
            { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
            { src: 'pwa-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}'],
          globIgnores: ['desktop-auth.html'],
          // страница возврата для приложения Windows всегда берётся с сервера, а не из кэша
          navigateFallbackDenylist: [/^\/desktop-auth/],
        },
      }),
    ],
  };
});
