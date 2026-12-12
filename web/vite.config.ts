/// <reference types="vitest/config" />
import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// The app always talks to the media server and the AI service through RELATIVE
// URLs (/live/..., /ai/...). In production Caddy serves the app on the same
// origin; in dev this proxy forwards them, so the code is identical in both.
export default defineConfig(({ mode }) => {
  // '' prefix: also load non-VITE_ vars. DEV_PROXY_TARGET is never exposed to the client.
  const env = loadEnv(mode, process.cwd(), '')
  const target = env.DEV_PROXY_TARGET || 'https://faceview.duckdns.org'
  // AI service: the server by default, or a local one (AI_PROXY_TARGET=http://localhost:8000).
  const aiTarget = env.AI_PROXY_TARGET || target

  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        // A new version waits for the user's OK ("Recharger"): never reload in the middle
        // of a live session.
        registerType: 'prompt',
        injectRegister: false, // registered from src/app/pwa/UpdatePrompt.tsx (no inline script, CSP-friendly)
        includeAssets: ['favicon.ico', 'favicon.svg', 'apple-touch-icon-180x180.png', 'robots.txt'],
        manifest: {
          id: '/',
          name: 'FACEConnect',
          short_name: 'FACEConnect',
          description: 'Reconnaître ses proches, discrètement.',
          lang: 'fr',
          dir: 'ltr',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          orientation: 'portrait',
          background_color: '#0b0f14',
          theme_color: '#0b0f14',
          categories: ['accessibility', 'health', 'medical'],
          icons: [
            { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
            { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
            { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
            {
              src: 'maskable-icon-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          // App shell only (hashed static files). PRIVACY: no runtimeCaching at all, so no
          // API response, photo or media is ever stored by the service worker.
          globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest,woff2}'],
          navigateFallback: '/index.html',
          // Media server and AI service are never handled by the SW.
          navigateFallbackDenylist: [/^\/live\//, /^\/ai\//],
          cleanupOutdatedCaches: true,
        },
      }),
    ],
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    server: {
      host: true, // reachable from a phone on the same LAN
      proxy: {
        // Regex keys: match /live/... and /ai/... only, never an app route.
        '^/live/': { target, changeOrigin: true, secure: true },
        '^/ai/': {
          target: aiTarget,
          changeOrigin: true,
          secure: aiTarget.startsWith('https:'),
          ws: true,
        },
      },
    },
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.ts'],
      css: false,
      restoreMocks: true,
      coverage: {
        provider: 'v8',
        include: ['src/**/*.{ts,tsx}'],
        exclude: ['src/**/*.test.{ts,tsx}', 'src/test/**', 'src/main.tsx', 'src/**/*.d.ts'],
        reporter: ['text-summary', 'html'],
      },
    },
  }
})
