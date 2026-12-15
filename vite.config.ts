import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { readFileSync } from 'node:fs'
import { preparePublic, rewriteArtCss } from './scripts/art/prepare-public'

export default defineConfig(async ({ command, mode }) => {
  const base = process.env.PAGES_BASE_PATH || '/'
  if (!/^\/(?:[a-zA-Z0-9._-]+\/)*$/.test(base)) throw new Error('Invalid PAGES_BASE_PATH')
  const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }
  const commit = process.env.GITHUB_SHA || process.env.RELEASE_COMMIT || 'local'
  const shippingPublic = await preparePublic(
    command === 'build' ? 'build' : mode === 'test' ? 'test' : 'dev'
  )
  return {
    base,
    publicDir: shippingPublic.directory,
    define: {
      __APP_VERSION__: JSON.stringify(version),
      __APP_COMMIT__: JSON.stringify(commit.slice(0, 7)),
      __ART_ASSETS__: JSON.stringify(shippingPublic.assets),
    },
    plugins: [
      {
        name: 'published-art-css',
        apply: 'build',
        enforce: 'pre',
        transform(code: string, id: string) {
          if (!id.split('?')[0].endsWith('.css')) return
          return { code: rewriteArtCss(code, shippingPublic.assets), map: null }
        },
      },
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'prompt',
        injectRegister: false,
        manifest: {
          id: base,
          name: '三国·山河',
          short_name: '三国山河',
          description: '水墨山河，回合制三国策略游戏',
          lang: 'zh-CN',
          start_url: base,
          scope: base,
          display: 'fullscreen',
          orientation: 'landscape',
          theme_color: '#eee5ce',
          background_color: '#eee5ce',
          icons: [
            { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
            {
              src: 'icons/maskable-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*'],
          globIgnores: ['**/*.map'],
          maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
          inlineWorkboxRuntime: true,
          cleanupOutdatedCaches: true,
          skipWaiting: false,
          clientsClaim: true,
          navigateFallback: `${base}index.html`,
        },
      }),
    ],
    server: {
      port: 8888,
    },
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    test: {
      globals: true,
      environment: 'node',
      include: ['src/**/*.test.ts'],
    },
  }
})
