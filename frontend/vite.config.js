import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// El service worker solo precachea la app (HTML, JS, CSS, íconos) para que
// abra sin señal. Los DATOS no pasan por aquí: los guarda servicios/api.js
// en IndexedDB, que sabe qué está desactualizado y qué falta por enviar.
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      workbox: {
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
        globPatterns: ['**/*.{js,css,html,png,svg,ico,woff2}'],
        // Notificaciones al celular (push y clic en la notificación).
        importScripts: ['/push-sw.js'],
      },
      manifest: {
        name: 'YoniWork',
        short_name: 'YoniWork',
        description: 'Administración de los negocios de Yoni',
        lang: 'es',
        theme_color: '#8fcdf3',
        background_color: '#f5f9fd',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      }
    })
  ],
  server: {
    proxy: { '/api': 'http://localhost:5000' }
  },
  build: { outDir: 'dist' }
})
