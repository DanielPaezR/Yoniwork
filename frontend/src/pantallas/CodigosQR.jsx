import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Printer, ExternalLink, Copy } from 'lucide-react'
import QRCode from 'qrcode'
import Cabecera from '../componentes/Cabecera'
import { useDatos, pedir } from '../servicios/api'

// Códigos QR para imprimir y pegar en cada mesa. Cada uno abre la carta de
// esa mesa; si el negocio recibe pedidos por QR, desde ahí se pide.
export default function CodigosQR() {
  const [params] = useSearchParams()
  const navegar = useNavigate()
  const { datos: negocios, recargar } = useDatos('/negocios')
  const id = Number(params.get('negocio')) || negocios?.[0]?.id
  const negocio = negocios?.find(n => n.id === id)
  const { datos: mesas } = useDatos(id ? `/mesas?negocio_id=${id}` : null)
  const [imagenes, setImagenes] = useState({})
  const url = m => `${location.origin}/m/${m.qr_token}`

  useEffect(() => {
    if (!mesas) return
    let vivo = true
    Promise.all(mesas.mesas.map(async m => [m.id, await QRCode.toDataURL(url(m), { margin: 1, width: 360, color: { dark: '#17324a' } })]))
      .then(pares => vivo && setImagenes(Object.fromEntries(pares)))
    return () => { vivo = false }
  }, [mesas])

  async function alternarPedidos() {
    try { await pedir('PATCH', `/negocios/${id}`, { pedidos_qr: !negocio.pedidos_qr }); recargar() }
    catch (e) { alert(e.message === 'Sin conexión' ? 'Necesitas señal.' : e.message) }
  }

  return (
    <>
      <div className="no-imprimir">
        <Cabecera titulo="Códigos QR" ayuda="qr" alVolver={() => navegar('/menu')} />
        {negocio && (
          <section className="tarjeta">
            <label className="interruptor">
              <input type="checkbox" checked={!!negocio.pedidos_qr} onChange={alternarPedidos} />
              En {negocio.nombre} los clientes pueden pedir desde el QR
            </label>
            <small className="tenue">
              {negocio.pedidos_qr
                ? 'Los pedidos llegan a la pantalla Pedidos "por confirmar"; el mesero los confirma y se cargan a la cuenta de la mesa. También pueden llamar al mesero o pedir la cuenta.'
                : 'El QR solo muestra la carta con precios. Los pedidos se hacen al mesero.'}
            </small>
          </section>
        )}
        <button className="boton primario grande" onClick={() => window.print()} disabled={!mesas?.mesas.length}><Printer size={18} /> Imprimir todos</button>
        {mesas && !mesas.mesas.length && <p className="tenue">Primero crea las mesas en Menú y mesas.</p>}
      </div>
      <div className="hoja-qr">
        {mesas?.mesas.map(m => (
          <div key={m.id} className="qr-tarjeta">
            <small>{negocio?.nombre}</small>
            {imagenes[m.id] ? <img src={imagenes[m.id]} alt={`QR mesa ${m.nombre}`} /> : <div className="qr-vacio" />}
            <strong>Mesa {m.nombre}</strong>
            <span>{negocio?.pedidos_qr ? 'Escanea para ver la carta y pedir' : 'Escanea para ver la carta'}</span>
            <div className="fila no-imprimir">
              <a className="boton chico" href={url(m)} target="_blank" rel="noreferrer"><ExternalLink size={13} /> Abrir</a>
              <button className="boton chico" onClick={() => navigator.clipboard?.writeText(url(m))}><Copy size={13} /> Copiar</button>
            </div>
          </div>
        ))}
      </div>
    </>
  )
}
