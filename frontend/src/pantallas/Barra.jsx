import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, X, Bell, Receipt, ChefHat, Wine, QrCode, ArrowUp, ArrowDown, ArrowUpDown } from 'lucide-react'
import { Hoja } from '../componentes/InventarioHojas'
import Cabecera from '../componentes/Cabecera'
import { useDatos, pedir, sesion } from '../servicios/api'
import { negocioCaja } from '../servicios/caja'
import { useSondeo, avisarNuevo } from '../servicios/barra'
import { pesos } from '../utils/formato'
import { textoOpciones, tituloPlato } from '../servicios/platos'

const haceMin = f => {
  const m = Math.floor((Date.now() - new Date(f)) / 60000)
  return m < 1 ? 'ahora' : `hace ${m} min`
}

// Pedidos: lo que piden las mesas por QR (confirmar), lo que hay que
// preparar en barra o cocina, y las mesas que llaman.
export default function Barra() {
  const esAdmin = sesion.usuario()?.rol === 'admin'
  const { datos: negocios } = useDatos('/negocios')
  const [negocioId, setNegocioId] = useState(negocioCaja())
  const id = negocioId || negocios?.[0]?.id || null
  const esDisco = negocios?.find(n => n.id === id)?.tipo === 'discoteca'
  const { datos, recargar } = useSondeo(id ? `/barra?negocio_id=${id}` : null, 6000)
  const [destino, setDestino] = useState(() => { try { return localStorage.getItem('barra_destino') || 'todo' } catch { return 'todo' } })
  const [ocupado, setOcupado] = useState(false)
  const vistos = useRef(null)

  // Suena cuando llega un pedido o un llamado nuevo.
  useEffect(() => {
    if (!datos) return
    const claves = new Set([...datos.items.filter(i => i.estado === 'por_confirmar').map(i => 'i' + i.id), ...datos.llamados.map(l => 'l' + l.id)])
    if (vistos.current && [...claves].some(k => !vistos.current.has(k))) avisarNuevo()
    vistos.current = claves
  }, [datos])

  const elegirDestino = d => { setDestino(d); try { localStorage.setItem('barra_destino', d) } catch {} }
  const accion = async (fn) => {
    setOcupado(true)
    try { await fn() } catch (e) { alert(e.message === 'Sin conexión' ? 'Necesitas señal.' : e.message) }
    await recargar()
    setOcupado(false)
  }

  const nuevos = useMemo(() => {
    const m = new Map()
    for (const i of datos?.items || []) {
      if (i.estado !== 'por_confirmar') continue
      if (!m.has(i.cuenta_id)) m.set(i.cuenta_id, { cuenta_id: i.cuenta_id, mesa: i.mesa, zona: i.zona, domicilio: i.cuenta_tipo === 'domicilio', nombre: i.cuenta_nombre, telefono: i.telefono, direccion: i.direccion, barrio: i.barrio, referencia: i.referencia, entrega: i.entrega, pago: i.pago_previsto, paga_con: i.paga_con, para_cuando: i.para_cuando, notas_dom: i.notas_domicilio, items: [] })
      m.get(i.cuenta_id).items.push(i)
    }
    return [...m.values()]
  }, [datos])
  // Los pedidos que tiene la cocina, en el orden en que los ve.
  const [ordenando, setOrdenando] = useState(false)
  const enCocina = useMemo(() => {
    const m = new Map()
    for (const i of datos?.items || []) {
      if (i.estado !== 'pendiente' || i.destino !== 'cocina' || !i.pedido_id) continue
      if (!m.has(i.pedido_id)) m.set(i.pedido_id, { id: i.pedido_id, numero: i.comanda, en: i.pedido_en, nombre: i.cuenta_tipo === 'domicilio' ? `🛵 ${i.cuenta_nombre || 'Domicilio'}` : i.mesa ? (/^\d+$/.test(i.mesa) ? `Mesa ${i.mesa}` : i.mesa) : i.cuenta_nombre || 'Para llevar', para: i.para_cuando && i.para_cuando !== 'Lo antes posible' ? i.para_cuando : '', items: [] })
      m.get(i.pedido_id).items.push(i)
    }
    return [...m.values()]
  }, [datos])
  function mover(k, a) {
    const ids = enCocina.map(x => x.id)
    ids.splice(a, 0, ...ids.splice(k, 1))
    accion(() => pedir('POST', '/barra/orden', { negocio_id: id, pedidos: ids }))
  }
  const preparar = (datos?.items || []).filter(i => ['pendiente', 'listo'].includes(i.estado) && (!esDisco || destino === 'todo' || i.destino === destino))

  return (
    <>
      <Cabecera titulo="Pedidos" ayuda="barra" />
      {esAdmin && (
        <div className="chips desplazable">
          {(negocios || []).map(n => (
            <button key={n.id} className={`chip cuenta ${id === n.id ? 'activo' : ''}`} style={{ '--color': n.color }}
              onClick={() => { localStorage.setItem('negocio_caja', n.id); setNegocioId(n.id) }}>{n.nombre}</button>
          ))}
        </div>
      )}
      {!datos && <p className="tenue">Cargando…</p>}

      {datos?.llamados.map(l => (
        <section key={l.id} className={`tarjeta llamado ${l.motivo}`}>
          {l.motivo === 'cuenta' ? <Receipt size={22} /> : <Bell size={22} />}
          <div className="crece">
            <strong>Mesa {l.mesa} {l.motivo === 'cuenta' ? 'pide la cuenta' : 'llama al mesero'}</strong>
            <small className="tenue">{l.zona ? `${l.zona} · ` : ''}{haceMin(l.creado_en)}</small>
          </div>
          <button className="boton chico" disabled={ocupado} onClick={() => accion(() => pedir('POST', `/barra/llamados/${l.id}/atender`))}>Atendido</button>
        </section>
      ))}

      {nuevos.length > 0 && <h3 className="titulo-seccion"><QrCode size={15} /> Nuevos por confirmar</h3>}
      {nuevos.length > 0 && <p className="tenue pequeño">Si el cliente cambió algo, corrige las cantidades o quita platos antes de confirmar. Después se editan en la cuenta.</p>}
      {nuevos.map(g => (
        <section key={g.cuenta_id} className="tarjeta pedido-qr">
          <div className="fila-titulo">
            {g.domicilio
              ? <strong>{g.entrega === 'recoger' ? '🛍️ Recoge en el local' : '🛵 Domicilio'} · {g.nombre}<small className="tenue"> · {g.telefono}</small></strong>
              : <strong>{g.mesa && /^\d+$/.test(g.mesa) ? 'Mesa ' : ''}{g.mesa || g.nombre}{g.zona ? <small className="tenue"> · {g.zona}</small> : null}</strong>}
            <small className="tenue">{haceMin(g.items[0].creado_en)}</small>
          </div>
          {g.domicilio && (g.direccion || g.barrio) && <small className="tenue">{[g.direccion, g.barrio].filter(Boolean).join(' · ')}{g.referencia ? ` (${g.referencia})` : ''}</small>}
          {g.domicilio && (g.pago || g.para_cuando || g.notas_dom) && <small className="tenue">{[g.pago && `Paga con ${g.pago}${g.paga_con ? ` de ${g.paga_con.toLocaleString('es-CO')}` : ''}`, g.para_cuando, g.notas_dom].filter(Boolean).join(' · ')}</small>}
          {g.items.map(i => (
            <div key={i.id} className="linea-pedido">
              <div className="contador mini">
                <button aria-label="Menos" disabled={ocupado || i.cantidad <= 1} onClick={() => accion(() => pedir('PATCH', `/caja/items/${i.id}`, { cantidad: i.cantidad - 1 }))}>−</button>
                <b>{i.cantidad}</b>
                <button aria-label="Más" disabled={ocupado} onClick={() => accion(() => pedir('PATCH', `/caja/items/${i.id}`, { cantidad: i.cantidad + 1 }))}>+</button>
              </div>
              <div className="crece">{tituloPlato(i).nombre}{textoOpciones(tituloPlato(i).opciones) && <small className="opciones-item">{textoOpciones(tituloPlato(i).opciones)}</small>}{i.notas && <small className="nota-pedido">{i.notas}</small>}</div>
              <span className="tenue">{pesos(i.precio * i.cantidad)}</span>
              <button className="icono" aria-label={`Quitar ${i.nombre}`} disabled={ocupado}
                onClick={() => accion(() => pedir('POST', '/barra/confirmar', { rechazar: [i.id] }))}><X size={16} /></button>
            </div>
          ))}
          <div className="fila">
            <button className="boton peligro" disabled={ocupado}
              onClick={() => confirm('¿Rechazar todo el pedido?') && accion(() => pedir('POST', '/barra/confirmar', { rechazar: g.items.map(i => i.id) }))}>Rechazar</button>
            <button className="boton exito crece" disabled={ocupado}
              onClick={() => accion(() => pedir('POST', '/barra/confirmar', { aceptar: g.items.map(i => i.id) }))}><Check size={16} /> Confirmar y cargar a la cuenta</button>
          </div>
        </section>
      ))}

      <h3 className="titulo-seccion">Por preparar y entregar</h3>
      {enCocina.length > 1 && <button className="boton grande" onClick={() => setOrdenando(true)}><ArrowUpDown size={16} /> Cambiar el orden de la cocina</button>}
      {ordenando && (
        <Hoja titulo="Orden de la cocina" alCerrar={() => setOrdenando(false)}>
          <p className="tenue pequeño">El primero es el que la cocina hace primero. Al mover uno, cambia de una en la pantalla de la cocina.</p>
          {enCocina.map((p, k) => (
            <div key={p.id} className="orden-fila">
              <b className="orden-n">{k + 1}</b>
              <div className="crece">
                <strong>{p.nombre}</strong> <small className="tenue">#{p.numero} · {haceMin(p.en)}{p.para ? ` · ${p.para}` : ''}</small>
                <small className="orden-platos">{p.items.map(i => `${i.cantidad} ${tituloPlato(i).nombre}`).join(', ')}</small>
              </div>
              {k > 1 && <button className="boton chico" disabled={ocupado} onClick={() => mover(k, 0)}>Primero</button>}
              <button className="icono" disabled={ocupado || !k} onClick={() => mover(k, k - 1)} aria-label={`Subir ${p.nombre}`}><ArrowUp size={22} /></button>
              <button className="icono" disabled={ocupado || k === enCocina.length - 1} onClick={() => mover(k, k + 1)} aria-label={`Bajar ${p.nombre}`}><ArrowDown size={22} /></button>
            </div>
          ))}
          {!enCocina.length && <p className="tenue centrado">La cocina no tiene pedidos.</p>}
        </Hoja>
      )}
      {/* Barra / cocina solo se separa en la discoteca; en el restaurante va todo junto. */}
      {esDisco && (
        <div className="segmentos">
          {[['todo', 'Todo', null], ['barra', 'Barra', Wine], ['cocina', 'Cocina', ChefHat]].map(([k, t, I]) => (
            <button key={k} className={`segmento ${destino === k ? 'activo' : ''}`} onClick={() => elegirDestino(k)}>{I && <I size={15} />} {t}</button>
          ))}
        </div>
      )}
      {datos && preparar.length === 0 && !datos.bebidas?.length && <p className="tenue centrado">Nada pendiente por aquí 🙌</p>}
      {datos?.bebidas?.length > 0 && (
        <section className="tarjeta bebidas-llevar">
          <strong>🥤 Bebidas por llevar</strong>
          {datos.bebidas.map(c => (
            <div key={c.id} className="llevar-fila">
              <div className="crece">
                <b>{c.cuenta_tipo === 'domicilio' ? `🛵 ${c.cuenta_nombre || 'Domicilio'}` : c.mesa ? (/^\d+$/.test(c.mesa) ? `Mesa ${c.mesa}` : c.mesa) : c.cuenta_nombre || 'Para llevar'}</b>
                <small>{c.bebidas.map(b => `${b.faltan}× ${b.nombre}`).join(' · ')}</small>
              </div>
              <button className="boton chico exito" disabled={ocupado} aria-label={`Ya se llevaron: ${c.mesa || c.cuenta_nombre || ''}`}
                onClick={() => accion(() => pedir('PATCH', `/caja/cuentas/${c.id}`, { bebidas_llevadas: Object.fromEntries(c.bebidas.map(b => [b.nombre, b.total])) }))}><Check size={13} /> Llevadas</button>
            </div>
          ))}
        </section>
      )}
      {preparar.map(i => (
        <div key={i.id} className={`preparar ${i.estado}`}>
          <div className="preparar-mesa">{i.cuenta_tipo === 'domicilio' ? '🛵' : i.mesa || i.cuenta_nombre || (esDisco ? 'Barra' : '—')}</div>
          <div className="crece">
            <strong>{i.cantidad}× {tituloPlato(i).nombre}</strong>
            {textoOpciones(tituloPlato(i).opciones) && <small className="opciones-item">{textoOpciones(tituloPlato(i).opciones)}</small>}
            <small className="tenue">{i.destino === 'cocina' ? 'Cocina' : esDisco ? 'Barra' : 'Bebida'} · {haceMin(i.creado_en)}{i.origen === 'qr' ? ' · QR' : ''}{i.adicional ? ' · ➕ Adicional' : ''}</small>
            {i.notas && <small className="nota-pedido">{i.notas}</small>}
          </div>
          <button className="boton chico exito" disabled={ocupado} onClick={() => accion(() => pedir('PATCH', `/barra/items/${i.id}`, { estado: 'entregado' }))}>
            <Check size={13} /> {i.cuenta_tipo === 'domicilio' ? 'Listo' : 'Entregado'}
          </button>
        </div>
      ))}
      <p className="tenue centrado pequeño">Se actualiza solo cada pocos segundos.</p>
    </>
  )
}
