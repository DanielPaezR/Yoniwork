// Entrada aparte para la pantalla de cocina (cocina.html). Solo carga la
// cocina: nada del resto de la app, sin router y sin service worker, para que
// aguante en televisores y aparatos con poco procesador.
import { createRoot } from 'react-dom/client'
import Cocina from './pantallas/Cocina'

createRoot(document.getElementById('root')).render(<Cocina />)
