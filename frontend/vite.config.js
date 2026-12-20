import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import fs from 'node:fs'
import path from 'node:path'

// La página de la cocina no lleva el manifiesto ni el service worker de la app:
// va sola y liviana para televisores con poco procesador.
const cocinaSinPWA = () => ({
  name: 'cocina-sin-pwa',
  apply: 'build',
  closeBundle() {
    const f = path.resolve('dist/cocina.html')
    if (!fs.existsSync(f)) return
    const html = fs.readFileSync(f, 'utf8')
      .replace(/<link rel="manifest"[^>]*>/g, '')
      .replace(/<script id="vite-plugin-pwa:register-sw"[^>]*><\/script>/g, '')
    fs.writeFileSync(f, html)
  },
})

// El service worker solo precachea la app (HTML, JS, CSS, íconos) para que
// abra sin señal. Los DATOS no pasan por aquí: los guarda servicios/api.js
// en IndexedDB, que sabe qué está desactualizado y qué falta por enviar.
export default defineConfig({
  plugins: [
    react(),
    cocinaSinPWA(),
    VitePWA({
      registerType: 'autoUpdate',
      workbox: {
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//, /^\/[ck]\//],
        globPatterns: ['**/*.{js,css,html,png,svg,ico,woff2,mp3}'],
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
        ],
        // Al mantener presionado el ícono (Android): directo a lo más usado.
        shortcuts: [
          { name: 'Anotar rápido', short_name: 'Anotar', url: '/agenda?anotar=1', icons: [{ src: '/icon-192.png', sizes: '192x192' }] },
          { name: 'Agregar a la agenda', short_name: 'Agregar', url: '/agenda?nuevo=1', icons: [{ src: '/icon-192.png', sizes: '192x192' }] },
          { name: 'Nueva lista', short_name: 'Nueva lista', url: '/agenda?nueva=lista', icons: [{ src: '/icon-192.png', sizes: '192x192' }] },
          { name: 'Caja', short_name: 'Caja', url: '/caja', icons: [{ src: '/icon-192.png', sizes: '192x192' }] }
        ]
      }
    })
  ],
  server: {
    proxy: { '/api': 'http://localhost:5000' }
  },
  build: {
    outDir: 'dist',
    // La pantalla de cocina es una página aparte y liviana (ver src/cocina.jsx).
    rollupOptions: { input: { main: 'index.html', cocina: 'cocina.html' } },
  }
})
