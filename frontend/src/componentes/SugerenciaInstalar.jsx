// Invita a instalar la app en la pantalla de inicio. En Android muestra el
// botón del navegador; en iPhone explica los pasos con dibujos de los botones
// de Safari (Apple no deja instalar con un botón).
import { useState } from 'react'
import { createPortal } from 'react-dom'
import { Download, X, Share, SquarePlus, Smartphone, Compass } from 'lucide-react'
import { useFormaDeInstalar, instalar, ocultaPorAhora, ahoraNo } from '../servicios/instalar'

export default function SugerenciaInstalar({ enLogin = false }) {
  const forma = useFormaDeInstalar()
  const [oculta, setOculta] = useState(ocultaPorAhora)
  const [pasos, setPasos] = useState(false)

  if (forma === 'instalada' || forma === 'no' || oculta) return null

  const cerrar = () => { ahoraNo(); setOculta(true) }
  async function tocar() {
    if (forma === 'boton') { await instalar(); return }
    setPasos(true)
  }

  return (
    <>
      <section className={`sugerencia-instalar ${enLogin ? 'en-login' : ''}`}>
        <img src="/icon-192.png" alt="" width="44" height="44" />
        <div className="crece">
          <strong>{enLogin ? 'Instala la app' : 'Instala YoniWork en tu celular'}</strong>
          <small>{enLogin ? 'Ábrela como app, también sin señal.' : 'Se abre como app, funciona sin señal y te llegan los avisos.'}</small>
        </div>
        <button className="boton primario chico" onClick={tocar}>
          {forma === 'boton' ? <><Download size={15} /> Instalar</> : 'Cómo'}
        </button>
        <button className="icono" onClick={cerrar} aria-label="Ahora no"><X size={16} /></button>
      </section>

      {pasos && createPortal(
        <div className="hoja-fondo" onClick={() => setPasos(false)}>
          <div className="hoja" onClick={e => e.stopPropagation()}>
            <div className="hoja-titulo">
              <h2>Instalar YoniWork</h2>
              <button className="icono" onClick={() => setPasos(false)} aria-label="Cerrar"><X size={20} /></button>
            </div>
            <PasosInstalar forma={forma} />
            <button className="boton primario grande" onClick={() => setPasos(false)}>Listo</button>
          </div>
        </div>,
        document.body
      )}
    </>
  )
}

export function PasosInstalar({ forma }) {
  if (forma === 'otra-app') {
    return (
      <ol className="pasos-instalar">
        <li><span className="num">1</span><div>Estás viendo la app dentro de otra aplicación (WhatsApp, Instagram…). Toca <b>⋯</b> o <b>⋮</b> y elige <b>Abrir en el navegador</b> <Compass size={16} />.</div></li>
        <li><span className="num">2</span><div>Ya en Safari o Chrome, vuelve a tocar <b>Cómo</b> y sigue los pasos.</div></li>
      </ol>
    )
  }
  if (forma === 'ios-safari' || forma === 'ios-otro') {
    return (
      <>
        <ol className="pasos-instalar">
          <li><span className="num">1</span><div>Toca <b>Compartir</b> <span className="tecla"><Share size={16} /></span>
            {forma === 'ios-safari' ? <> en la barra de Safari. Si no lo ves, toca primero <b>⋯</b>.</> : ' arriba a la derecha, junto a la dirección.'}</div></li>
          <li><span className="num">2</span><div>Baja un poco y toca <b>Agregar a inicio</b> <span className="tecla"><SquarePlus size={16} /></span>.</div></li>
          <li><span className="num">3</span><div>Toca <b>Agregar</b>, arriba a la derecha.</div></li>
          <li><span className="num">4</span><div>Abre YoniWork desde el ícono nuevo <span className="tecla"><Smartphone size={16} /></span> y entra con tu usuario (el iPhone pide entrar otra vez dentro de la app).</div></li>
        </ol>
        {forma === 'ios-otro' && <p className="tenue">Si no ves "Agregar a inicio", abre esta página en <b>Safari</b> y hazlo desde ahí.</p>}
        <p className="tenue">En iPhone las notificaciones solo funcionan con la app instalada así.</p>
      </>
    )
  }
  return (
    <ol className="pasos-instalar">
      <li><span className="num">1</span><div>Toca el menú <b>⋮</b> arriba a la derecha del navegador.</div></li>
      <li><span className="num">2</span><div>Elige <b>Instalar app</b> o <b>Agregar a la pantalla principal</b>.</div></li>
      <li><span className="num">3</span><div>Confirma con <b>Instalar</b> y ábrela desde el ícono nuevo.</div></li>
    </ol>
  )
}
