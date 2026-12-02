// Se carga dentro del service worker de la PWA (workbox.importScripts).
// Muestra las notificaciones que manda el servidor y, al tocarlas, abre la
// app en la pantalla correspondiente.
self.addEventListener('push', evento => {
  let d = {}
  try { d = evento.data ? evento.data.json() : {} } catch { d = { titulo: evento.data && evento.data.text() } }
  const titulo = d.titulo || 'YoniWork'
  evento.waitUntil(self.registration.showNotification(titulo, {
    body: d.cuerpo || '',
    icon: '/icon-192.png',
    badge: '/badge-96.png',
    tag: d.etiqueta || undefined,
    renotify: Boolean(d.etiqueta),
    data: { url: d.url || '/' },
    vibrate: [120, 60, 120],
  }))
})

self.addEventListener('notificationclick', evento => {
  evento.notification.close()
  const url = new URL((evento.notification.data && evento.notification.data.url) || '/', self.location.origin).href
  evento.waitUntil((async () => {
    const ventanas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    for (const v of ventanas) {
      if (v.url.startsWith(self.location.origin) && 'focus' in v) {
        await v.focus()
        if ('navigate' in v) return v.navigate(url)
        return
      }
    }
    return self.clients.openWindow(url)
  })())
})
