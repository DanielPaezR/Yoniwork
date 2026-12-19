// Rutas de la zona de juegos (se carga aparte para no pesar en la app).
import { Routes, Route } from 'react-router-dom'
import Juegos from './Juegos'
import JuegoDomino from './JuegoDomino'
import MarcoJuego from './MarcoJuego'
import RelojAjedrez from './RelojAjedrez'
import AnotadorCartas from './AnotadorCartas'
import TiroAlBlanco from './TiroAlBlanco'
import MarcadorPingPong from './MarcadorPingPong'

export default function ZonaJuegos() {
  return (
    <div className="zona-juegos-raiz">
      <Routes>
        <Route path="/carta/:moduloId/juegos" element={<Juegos />} />
        <Route path="/carta/:moduloId/juegos/domino" element={<JuegoDomino />} />
        <Route path="/carta/:moduloId/juegos/ajedrez" element={<RelojAjedrez />} />
        <Route path="/carta/:moduloId/juegos/cartas" element={<AnotadorCartas />} />
        <Route path="/carta/:moduloId/juegos/tiro" element={<TiroAlBlanco />} />
        <Route path="/carta/:moduloId/juegos/pingpong" element={<MarcadorPingPong />} />
        <Route path="/carta/:moduloId/juegos/:juegoId" element={<MarcoJuego />} />
      </Routes>
    </div>
  )
}
