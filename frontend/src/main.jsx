import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App.jsx'
import './estilos.css'
import { escucharInstalacion } from './servicios/instalar'

escucharInstalacion()

// iPhone ignora "user-scalable=no": se frena aquí el zoom con dos dedos (el de
// doble toque lo frena el CSS con touch-action), para que arrastrar mesas no termine moviendo la página.
const sinZoom = e => e.preventDefault()
document.addEventListener('gesturestart', sinZoom, { passive: false })
document.addEventListener('gesturechange', sinZoom, { passive: false })
document.addEventListener('touchmove', e => { if (e.touches.length > 1) e.preventDefault() }, { passive: false })

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>
)
