import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import basicSsl from '@vitejs/plugin-basic-ssl';
import { geminiTuningPlugin } from './server/geminiTuningPlugin';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const useHttps = env.VITE_HTTPS === 'true' || process.env.VITE_HTTPS === 'true';

  return {
    base: './',
    plugins: [
      react(),
      tailwindcss(),
      geminiTuningPlugin(process.cwd()),
      ...(useHttps ? [basicSsl()] : []),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'favicon.svg',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
        ],
        manifest: {
          name: 'StageTune — Guitar & Ukulele Tuner',
          short_name: 'StageTune',
          description:
            'Precision chromatic, auto, and manual tuner for electric guitar, acoustic guitar, and ukulele.',
          theme_color: '#0b0c0f',
          background_color: '#0b0c0f',
          display: 'standalone',
          orientation: 'portrait',
          start_url: './',
          scope: './',
          icons: [
            {
              src: 'pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: 'pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any maskable',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
          navigateFallbackDenylist: [/^\/api\//],
        },
      }),
    ],
    server: {
      port: 5173,
      host: true,
      allowedHosts: ['.trycloudflare.com', '.ts.net'],
    },
  };
});
