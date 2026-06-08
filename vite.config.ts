import { defineConfig, loadEnv } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const allowedHosts = env.ALLOWED_HOSTS
    ? env.ALLOWED_HOSTS.split(',')
        .map((h) => h.trim())
        .filter(Boolean)
    : []
  const sidecar = `http://127.0.0.1:${env.SIDECAR_PORT ?? 12316}`

  const proxy = {
    '/logseq-cli': {
      target: sidecar,
      changeOrigin: true,
      secure: false,
      rewrite: (path: string) => path.replace(/^\/logseq-cli/, ''),
    },
  }

  return {
    plugins: [
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['apple-touch-icon.png'],
        manifest: {
          name: 'Pencil Capture',
          short_name: 'Pencil',
          description:
            'Apple Pencil handwriting capture that sends ink to the Logseq journal.',
          theme_color: '#0d0f12',
          background_color: '#0d0f12',
          display: 'standalone',
          orientation: 'any',
          start_url: '/',
          scope: '/',
          icons: [
            { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
            {
              src: 'icon-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          navigateFallbackDenylist: [/^\/logseq-cli/],
          runtimeCaching: [
            {
              urlPattern: ({ url }) => url.pathname.startsWith('/logseq-cli'),
              handler: 'NetworkOnly',
            },
          ],
        },
      }),
    ],
    server: {
      host: true,
      port: 5174,
      allowedHosts,
      proxy,
    },
    preview: {
      host: true,
      port: 4173,
      allowedHosts,
      proxy,
    },
  }
})
