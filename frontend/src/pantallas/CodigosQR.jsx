import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Printer, ExternalLink, Copy, Download } from 'lucide-react'
import QRCode from 'qrcode'
import Cabecera from '../componentes/Cabecera'
import { useDatos, pedir } from '../servicios/api'
import { hojasDeTarjetas, hojaAfiche, pdfDeHojas, descargar } from '../servicios/pdfQR'

// Códigos QR para imprimir.
//  - Si desde el QR NO se pide ni se llama al mesero: es solo para ver la
//    carta, así que basta UN QR para todo el local (el mismo en todas las
//    mesas), que abre la carta.
//  - Si se pide o se llama al mesero desde el QR: cada mesa necesita SU QR,
//    para saber de qué mesa viene el pedido.
// Se descarga un PDF listo para mandar a imprimir.
export default function CodigosQR() {
  const [params] = useSearchParams()
  const navegar = useNavigate()
  const { datos: negocios, recargar } = useDatos('/negocios')
  const id = Number(params.get('negocio')) || negocios?.[0]?.id
  const negocio = negocios?.find(n => n.id === id)
  const { datos: mesas } = useDatos(id ? `/mesas?negocio_id=${id}` : null)
  const { datos: carta } = useDatos(id ? `/carta?negocio_id=${id}` : null)
  const [imagenes, setImagenes] = useState({})
  const [armando, setArmando] = useState(false)
  const porMesa = !!(negocio?.pedidos_qr || negocio?.llamar_qr)
  const urlMesa = m => `${location.origin}/m/${m.qr_token}`
  const urlCarta = carta?.carta?.carta_token ? `${location.origin}/carta/${carta.carta.carta_token}` : null
  const ayudaMesa = negocio?.pedidos_qr ? 'Escanea para ver la carta y pedir' : 'Escanea para ver la carta o llamar al mesero'

  useEffect(() => {
    let vivo = true
    const lista = porMesa ? (mesas?.mesas || []).map(m => [m.id, urlMesa(m)]) : urlCarta ? [['carta', urlCarta]] : []
    Promise.all(lista.map(async ([k, u]) => [k, await QRCode.toDataURL(u, { margin: 1, width: 360, color: { dark: '#17324a' } })]))
      .then(pares => vivo && setImagenes(Object.fromEntries(pares)))
    return () => { vivo = false }
  }, [mesas, porMesa, urlCarta])

  async function alternar(campo) {
    if (campo === 'pedidos_qr' && !negocio.pedidos_qr && !confirm('¿Seguro? Yoni prefiere que en el local los pedidos los tome el mesero. Los clientes de domicilio piden por el enlace de domicilios.')) return
    try { await pedir('PATCH', `/negocios/${id}`, { [campo]: !negocio[campo] }); recargar() }
    catch (e) { alert(e.message === 'Sin conexión' ? 'Necesitas señal.' : e.message) }
  }

  async function bajarPdf() {
    setArmando(true)
    try {
      let hojas
      if (porMesa) {
        hojas = await hojasDeTarjetas(mesas.mesas.map(m => ({
          negocio: negocio.nombre, titulo: /^\d+$/.test(m.nombre) ? `Mesa ${m.nombre}` : m.nombre, ayuda: ayudaMesa, url: urlMesa(m),
        })))
      } else {
        // Un afiche grande + una hoja con 6 copias para poner en las mesas.
        const t = { negocio: negocio.nombre, titulo: 'Nuestra carta', ayuda: 'Escanea para ver la carta', url: urlCarta }
        hojas = [await hojaAfiche({ ...t, titulo: 'Mira nuestra carta', ayuda: 'Escanea con la cámara del celular' }), ...(await hojasDeTarjetas(Array(6).fill(t)))]
      }
      // Sin tildes ni símbolos: algunos navegadores no respetan el nombre si los tiene.
      const nombre = `QR ${negocio.nombre}${porMesa ? ' por mesa' : ''}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9 _-]/g, '').trim().replace(/\s+/g, '-') + '.pdf'
      descargar(await pdfDeHojas(hojas), nombre)
    } catch (e) { alert(e.message) }
    setArmando(false)
  }

  const listo = porMesa ? mesas?.mesas.length > 0 : !!urlCarta

  return (
    <>
      <div className="no-imprimir">
        <Cabecera titulo="Códigos QR" ayuda="qr" alVolver={() => navegar('/menu')} />
        {negocio && (
          <section className="tarjeta">
            <label className="interruptor">
              <input type="checkbox" checked={!!negocio.pedidos_qr} onChange={() => alternar('pedidos_qr')} />
              En {negocio.nombre} los clientes pueden pedir desde el QR de la mesa
            </label>
            <small className="tenue">
              {negocio.pedidos_qr
                ? 'Los pedidos llegan a la pantalla Pedidos "por confirmar"; el mesero los confirma y se cargan a la cuenta de la mesa.'
                : 'Apagado: el QR solo muestra la carta con precios y los pedidos los toma el mesero. Los domicilios se piden por el enlace de domicilios (Caja → Domicilios → Menú del día).'}
            </small>
            <label className="interruptor">
              <input type="checkbox" checked={!!negocio.llamar_qr} onChange={() => alternar('llamar_qr')} />
              Desde el QR pueden llamar al mesero y pedir la cuenta
            </label>
            <p className={`aviso ${porMesa ? '' : 'positivo-fondo'}`}>
              {porMesa
                ? <>Como desde el QR se {negocio.pedidos_qr ? 'pide' : 'llama al mesero'}, <b>cada mesa lleva su propio QR</b> (así se sabe de qué mesa es). Son {mesas?.mesas.length || 0}.</>
                : <>Como el QR es solo para ver la carta, <b>es uno solo para todo el local</b>: el mismo en todas las mesas. Si cambian las mesas, no hay que volver a imprimir.</>}
            </p>
          </section>
        )}
        <div className="fila">
          <button className="boton primario grande crece" onClick={bajarPdf} disabled={!listo || armando}>
            <Download size={18} /> {armando ? 'Armando el PDF…' : 'Descargar PDF para imprimir'}
          </button>
          <button className="boton grande" style={{ width: 56, flex: "none" }} onClick={() => window.print()} disabled={!listo} aria-label="Imprimir desde aquí"><Printer size={18} /></button>
        </div>
        {porMesa && mesas && !mesas.mesas.length && <p className="tenue">Primero crea las mesas en Menú y mesas.</p>}
      </div>
      <div className={`hoja-qr ${porMesa ? '' : 'una'}`}>
        {porMesa ? mesas?.mesas.map(m => (
          <div key={m.id} className="qr-tarjeta">
            <small>{negocio?.nombre}</small>
            {imagenes[m.id] ? <img src={imagenes[m.id]} alt={`QR mesa ${m.nombre}`} /> : <div className="qr-vacio" />}
            <strong>{/^\d+$/.test(m.nombre) ? `Mesa ${m.nombre}` : m.nombre}</strong>
            <span>{ayudaMesa}</span>
            <div className="fila no-imprimir">
              <a className="boton chico" href={urlMesa(m)} target="_blank" rel="noreferrer"><ExternalLink size={13} /> Abrir</a>
              <button className="boton chico" onClick={() => navigator.clipboard?.writeText(urlMesa(m))}><Copy size={13} /> Copiar</button>
            </div>
          </div>
        )) : urlCarta && (
          <div className="qr-tarjeta">
            <small>{negocio?.nombre}</small>
            {imagenes.carta ? <img src={imagenes.carta} alt="QR de la carta" /> : <div className="qr-vacio" />}
            <strong>Nuestra carta</strong>
            <span>Escanea para ver la carta</span>
            <div className="fila no-imprimir">
              <a className="boton chico" href={urlCarta} target="_blank" rel="noreferrer"><ExternalLink size={13} /> Abrir</a>
              <button className="boton chico" onClick={() => navigator.clipboard?.writeText(urlCarta)}><Copy size={13} /> Copiar</button>
            </div>
          </div>
        )}
      </div>
    </>
  )
}
