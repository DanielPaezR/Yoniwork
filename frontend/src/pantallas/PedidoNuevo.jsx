import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Minus, Plus, Send, Save, TrendingUp, TrendingDown } from 'lucide-react'
import Cabecera from '../componentes/Cabecera'
import { useDatos, escribir } from '../servicios/api'
import { pesos, cantidad, fechaCorta, hace } from '../utils/formato'

const RAZON = {
  como_ultimo: 'Aún no hay dos conteos: se sugiere lo mismo del último pedido',
  bajo_minimo: 'Está por debajo del mínimo',
  sin_datos: 'Sin conteos ni pedidos anteriores: decide tú la cantidad',
}

// Número de WhatsApp: los celulares colombianos (10 dígitos que empiezan
// por 3) llevan el 57 adelante.
function numeroWhatsapp(tel) {
  const d = String(tel || '').replace(/\D/g, '')
  if (d.length === 10 && d.startsWith('3')) return '57' + d
  return d
}

export default function PedidoNuevo() {
  const { id } = useParams()
  const navegar = useNavigate()
  const { datos, desdeCache, en } = useDatos(`/proveedores/${id}/sugerencia`)
  const { datos: negocios } = useDatos('/negocios')
  const [cant, setCant] = useState(null)
  const [enviando, setEnviando] = useState(false)

  useEffect(() => {
    if (datos && !cant) setCant(Object.fromEntries(datos.sugerencias.map(s => [s.id, s.cantidad_sugerida])))
  }, [datos, cant])

  const lineas = useMemo(() => (datos && cant ? datos.sugerencias.filter(s => cant[s.id] > 0) : []), [datos, cant])
  const total = lineas.reduce((a, s) => a + cant[s.id] * (s.precio_compra || 0), 0)

  if (!datos || !cant) return <><Cabecera titulo="Nuevo pedido" alVolver={() => navegar(-1)} /><p className="tenue">Calculando…</p></>
  const { proveedor } = datos
  const negocio = negocios?.find(n => n.id === proveedor.negocio_id)?.nombre || ''
  const cambiar = (iid, delta) => setCant(c => ({ ...c, [iid]: Math.max(0, Math.round(((c[iid] || 0) + delta) * 100) / 100) }))

  function mensaje() {
    const saludo = proveedor.contacto ? `Hola ${proveedor.contacto}` : 'Hola'
    const filas = lineas.map(s => `• ${cantidad(cant[s.id])} ${s.unidad_compra} de ${s.nombre}`).join('\n')
    return `${saludo}, le hago el pedido de ${negocio}:\n\n${filas}\n\n¡Gracias!`
  }

  async function guardar(conWhatsapp) {
    if (!lineas.length) return alert('El pedido está vacío')
    // La ventana de WhatsApp se abre antes de esperar al servidor: si se
    // abre después de un await, el celular la bloquea como emergente.
    const ventana = conWhatsapp && proveedor.telefono
      ? window.open(`https://wa.me/${numeroWhatsapp(proveedor.telefono)}?text=${encodeURIComponent(mensaje())}`, '_blank')
      : null
    if (conWhatsapp && !proveedor.telefono) {
      await navigator.clipboard?.writeText(mensaje()).catch(() => {})
      alert('Este proveedor no tiene teléfono. Copié el pedido para que lo pegues donde quieras.')
    }
    setEnviando(true)
    try {
      await escribir('/pedidos', {
        negocio_id: proveedor.negocio_id, proveedor_id: proveedor.id, fecha: new Date().toISOString(),
        items: lineas.map(s => ({ insumo_id: s.id, cantidad_compra: cant[s.id], precio_unitario: s.precio_compra })),
      }, { descripcion: `Pedido a ${proveedor.nombre} (${lineas.length} insumos)` })
      navegar('/proveedores?ver=pedidos', { replace: true })
    } catch (e) {
      ventana?.close()
      alert(e.message)
    } finally {
      setEnviando(false)
    }
  }

  return (
    <>
      <Cabecera titulo={proveedor.nombre} ayuda="pedido-proveedor" alVolver={() => navegar(-1)} />
      {desdeCache && en && <p className="aviso">Sin señal: cálculo de {hace(en)}. El pedido se guarda y se envía al volver.</p>}
      <p className="tenue">
        Cantidades para que alcance {proveedor.modo_pedido === 'ciclo' ? `${proveedor.cada_dias} días` : 'unos 8 días'} más
        {' '}{proveedor.dias_entrega} de entrega, según lo que se gastó entre los últimos conteos.
      </p>

      {datos.sugerencias.map(s => (
        <section key={s.id} className={`tarjeta sugerencia ${cant[s.id] > 0 ? 'activa' : ''}`}>
          <div className="fila-titulo">
            <strong>{s.nombre}</strong>
            <div className="contador">
              <button onClick={() => cambiar(s.id, -1)} aria-label="Menos"><Minus size={16} /></button>
              <span>{cantidad(cant[s.id])}</span>
              <button onClick={() => cambiar(s.id, 1)} aria-label="Más"><Plus size={16} /></button>
            </div>
          </div>
          <div className="sugerencia-datos">
            <span>Hay ~<b>{s.stock_estimado === null ? '?' : `${cantidad(s.stock_estimado)} ${s.unidad_base}`}</b></span>
            {s.consumo_semana !== null && (
              <span>
                Gasta <b>{cantidad(s.consumo_semana)} {s.unidad_base}/sem</b>
                {s.tendencia !== null && Math.abs(s.tendencia) >= 10 && (s.tendencia > 0
                  ? <em className="negativo"> <TrendingUp size={11} /> {s.tendencia}%</em>
                  : <em className="positivo"> <TrendingDown size={11} /> {-s.tendencia}%</em>)}
              </span>
            )}
            {s.dias_restantes !== null && <span className={s.dias_restantes <= 2 ? 'negativo' : ''}>Alcanza <b>{s.dias_restantes} día{s.dias_restantes === 1 ? "" : "s"}</b></span>}
            {s.ultimo_pedido && <span>Último: <b>{cantidad(s.ultimo_pedido.cantidad_compra)} {s.unidad_compra}</b> el {fechaCorta(s.ultimo_pedido.fecha)}</span>}
          </div>
          <small className="tenue">
            {cantidad(cant[s.id])} {s.unidad_compra}
            {s.factor_compra !== 1 ? ` = ${cantidad(cant[s.id] * s.factor_compra)} ${s.unidad_base}` : ''}
            {s.precio_compra ? ` · ${pesos(cant[s.id] * s.precio_compra)}` : ''}
            {RAZON[s.razon] ? ` · ${RAZON[s.razon]}` : ''}
          </small>
        </section>
      ))}

      <div className="barra-cobro">
        <div><small>{lineas.length} insumo{lineas.length === 1 ? '' : 's'} · aprox.</small><strong>{pesos(total)}</strong></div>
        <div className="fila">
          <button className="boton" onClick={() => guardar(false)} disabled={enviando || !lineas.length} aria-label="Solo guardar"><Save size={18} /></button>
          <button className="boton whatsapp" onClick={() => guardar(true)} disabled={enviando || !lineas.length}><Send size={18} /> WhatsApp</button>
        </div>
      </div>
      <div style={{ height: 90 }} />
    </>
  )
}
