// Lo que ve el cliente al escanear el QR de su mesa. No necesita cuenta ni
// instalar nada. Si el negocio recibe pedidos por QR, arma su pedido, lo
// envía a la barra (un mesero lo confirma), llama al mesero o pide la cuenta.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { Plus, Minus, ShoppingBag, Bell, Receipt, X, Send, PartyPopper } from 'lucide-react'
import { uuid } from '../servicios/api'
import { pesos } from '../utils/formato'
import { tieneOpciones, textoOpciones, claveLinea, generalesDe } from '../servicios/platos'
import ElegirPlato from '../componentes/ElegirPlato'

const ESTADO = { por_confirmar: 'Por confirmar', pendiente: 'Preparando', listo: 'Listo', entregado: 'Entregado' }

async function api(metodo, ruta, cuerpo) {
  const r = await fetch('/api/publico' + ruta, {
    method: metodo, headers: { 'Content-Type': 'application/json' }, body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  }).catch(() => { throw new Error('Sin conexión. Revisa tu internet e intenta otra vez.') })
  const d = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(d.error || 'Algo salió mal')
  return d
}

export default function MenuPublico() {
  const { token } = useParams()
  // /d/… = pedido a domicilio (sin mesa); /m/… = mesa por QR.
  const dom = location.pathname.startsWith('/d/')
  const ruta = dom ? `/domicilio/${token}` : `/mesa/${token}`
  const [misDatos, setMisDatos] = useState(() => { try { return JSON.parse(localStorage.getItem('mis_datos_domicilio')) || {} } catch { return {} } })
  const [listo, setListo] = useState(null)
  const [datos, setDatos] = useState(null)
  const [error, setError] = useState('')
  const [categoria, setCategoria] = useState(null)
  const [carrito, setCarrito] = useState(() => { try { return JSON.parse(sessionStorage.getItem('carrito2_' + token)) || {} } catch { return {} } })
  const [verCarrito, setVerCarrito] = useState(false)
  const [aviso, setAviso] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [fotoGrande, setFotoGrande] = useState(null)
  const [eligiendo, setEligiendo] = useState(null)

  const cargar = useCallback(() => api('GET', ruta).then(d => { setDatos(d); setError('') }).catch(e => setError(e.message)), [ruta])
  useEffect(() => { cargar() }, [cargar])
  // Mientras haya cuenta abierta, se refresca el estado de lo pedido.
  useEffect(() => {
    if (!datos?.recibe_pedidos) return
    const t = setInterval(() => document.visibilityState === 'visible' && cargar(), 15000)
    return () => clearInterval(t)
  }, [datos?.recibe_pedidos, cargar])
  useEffect(() => { try { sessionStorage.setItem('carrito2_' + token, JSON.stringify(carrito)) } catch {} }, [carrito, token])
  useEffect(() => {
    if (datos) document.title = dom ? `${datos.negocio.nombre} · Domicilios` : `${datos.negocio.nombre} · Mesa ${datos.mesa.nombre}`
  }, [datos])
  useEffect(() => { if (!aviso) return; const t = setTimeout(() => setAviso(''), 4000); return () => clearTimeout(t) }, [aviso])

  // El carrito va por línea: el mismo plato puede ir dos veces con distinta forma.
  const lineas = useMemo(() => Object.entries(carrito)
    .map(([clave, x]) => ({ ...x, clave, item: datos?.items.find(i => i.id === x.menu_item_id) }))
    .filter(x => x.item && x.cantidad > 0), [carrito, datos])
  const totalCarrito = lineas.reduce((a, x) => a + (x.precio ?? x.item.precio) * x.cantidad, 0)
  const nCarrito = lineas.reduce((a, x) => a + x.cantidad, 0)

  if (error && !datos) return <div className="publico"><div className="vacio"><h2>Ups</h2><p>{error}</p></div></div>
  if (!datos) return <div className="publico"><p className="tenue centrado">Cargando la carta…</p></div>

  const puedePedir = datos.recibe_pedidos
  const sumar = (clave, d) => setCarrito(c => {
    const cant = Math.max(0, (c[clave]?.cantidad || 0) + d)
    const n = { ...c, [clave]: { ...c[clave], cantidad: cant } }
    if (!cant) delete n[clave]
    return n
  })
  const simple = i => claveLinea({ menu_item_id: i.id })
  // Sin opciones se suma directo; con opciones se abre para elegir.
  function agregar(i) {
    if (tieneOpciones(i, generalesDe(i, datos))) return setEligiendo(i)
    const k = simple(i)
    setCarrito(c => ({ ...c, [k]: { menu_item_id: i.id, ...c[k], cantidad: (c[k]?.cantidad || 0) + 1 } }))
  }
  function agregarElegido(l) {
    const k = claveLinea({ ...l, notas: '' })
    setCarrito(c => ({ ...c, [k]: { ...l, notas: l.notas || c[k]?.notas || '', cantidad: (c[k]?.cantidad || 0) + l.cantidad } }))
    setEligiendo(null)
    setAviso(`${l.nombre} agregado al pedido`)
  }
  const enCarrito = i => lineas.filter(x => x.item.id === i.id).reduce((a, x) => a + x.cantidad, 0)
  const precioDe = i => (i.presentaciones?.length > 1 ? `desde ${pesos(Math.min(...i.presentaciones.map(p => p.precio)))}` : pesos(i.precio))
  const grupos = datos.categorias
    .filter(c => !categoria || c.id === categoria)
    .map(c => ({ ...c, items: datos.items.filter(i => i.categoria_id === c.id) }))
  const sinCategoria = datos.items.filter(i => !datos.categorias.some(c => c.id === i.categoria_id))

  async function enviar() {
    setEnviando(true)
    try {
      if (dom && (!misDatos.nombre?.trim() || (misDatos.telefono || '').replace(/\D/g, '').length < 7 || !misDatos.direccion?.trim())) {
        throw new Error('Escribe tu nombre, tu celular y la dirección')
      }
      const r = await api('POST', `${ruta}/pedido`, {
        client_uuid: uuid(),
        items: lineas.map(x => ({ menu_item_id: x.item.id, cantidad: x.cantidad, notas: x.notas, presentacion_id: x.presentacion_id, sin: x.sin, extras: x.extras, adiciones: x.adiciones })),
        ...(dom ? { ...misDatos, pago: misDatos.pago || 'efectivo' } : {}),
      })
      setCarrito({})
      setVerCarrito(false)
      if (dom) {
        try { localStorage.setItem('mis_datos_domicilio', JSON.stringify({ ...misDatos, notas: '' })) } catch {}
        setListo({ total: r.total, lineas })
        window.scrollTo(0, 0)
      } else setAviso('¡Pedido enviado! Un mesero lo confirma en un momento.')
      cargar()
    } catch (e) { alert(e.message) } finally { setEnviando(false) }
  }
  async function llamar(motivo) {
    try {
      await api('POST', `/mesa/${token}/llamar`, { motivo })
      setAviso(motivo === 'cuenta' ? 'Listo, ya te llevamos la cuenta.' : 'Listo, un mesero va para tu mesa.')
    } catch (e) { setAviso(e.message) }
  }

  const tarjetaItem = i => (
    <div key={i.id} className={`carta-item ${i.disponible ? '' : 'agotado'}`}>
      {i.foto_url && (
        <button className="carta-foto" onClick={() => setFotoGrande(i)} aria-label={`Ver foto de ${i.nombre}`}>
          <img src={i.foto_url} alt="" loading="lazy" />
        </button>
      )}
      <div className="crece">
        <strong>{i.nombre}</strong>
        {i.descripcion && <small>{i.descripcion}</small>}
        <span className="carta-precio">{i.disponible ? precioDe(i) : 'Agotado'}</span>
        {i.disponible && i.presentaciones?.length > 1 && <small className="carta-presentaciones">{i.presentaciones.map(p => p.nombre).join(' · ')}</small>}
      </div>
      {puedePedir && i.disponible && (!tieneOpciones(i, generalesDe(i, datos)) && carrito[simple(i)]?.cantidad
        ? <div className="contador">
            <button onClick={() => sumar(simple(i), -1)} aria-label="Menos"><Minus size={16} /></button>
            <span>{carrito[simple(i)].cantidad}</span>
            <button onClick={() => sumar(simple(i), 1)} aria-label="Más"><Plus size={16} /></button>
          </div>
        : <button className="carta-agregar" onClick={() => agregar(i)} aria-label={`Agregar ${i.nombre}`}><Plus size={18} />{enCarrito(i) > 0 && <b className="insignia">{enCarrito(i)}</b>}</button>)}
    </div>
  )

  return (
    <div className="publico" style={{ '--marca': datos.negocio.color }}>
      <header className="publico-cabeza">
        <img src="/logo.svg" alt="" width="40" height="40" />
        <div>
          <h1>{datos.negocio.nombre}</h1>
          <p>{dom ? '🛵 Domicilios' : <>Mesa {datos.mesa.nombre}{datos.mesa.zona ? ` · ${datos.mesa.zona}` : ''}</>}</p>
        </div>
      </header>

      {listo && (
        <section className="tarjeta publico-listo">
          <h2>¡Recibimos tu pedido! 🙌</h2>
          <p>{listo.lineas.map(x => `${x.cantidad}× ${x.item.nombre}`).join(', ')}</p>
          <p>Total {pesos(listo.total)}{misDatos.pago === 'transferencia' ? ' · pagas por transferencia' : ' · pagas en efectivo al recibir'}.</p>
          <p className="tenue">Te escribimos por WhatsApp para confirmar y te avisamos cuando salga.</p>
          <button className="boton" onClick={() => setListo(null)}>Pedir algo más</button>
        </section>
      )}
      {dom && datos.menu_dia && (
        <section className="tarjeta publico-menu-dia">
          <h2>Menú de hoy</h2>
          <p>{datos.menu_dia}</p>
        </section>
      )}
      {dom && !datos.recibe_pedidos && <p className="aviso">En este momento no estamos recibiendo pedidos por aquí. Escríbenos por WhatsApp 🙂</p>}
      {datos.evento && (
        <section className="publico-evento">
          <PartyPopper size={20} />
          <div>
            <strong>Hoy: {datos.evento.nombre}</strong>
            {(datos.evento.descripcion || datos.evento.cobra_cover) && (
              <small>{[datos.evento.descripcion, datos.evento.cobra_cover && `Cover ${pesos(datos.evento.cover)}`].filter(Boolean).join(' · ')}</small>
            )}
          </div>
        </section>
      )}

      {!dom && datos.pedidos_qr && !puedePedir && <p className="aviso">Todavía no estamos recibiendo pedidos por aquí. Mira la carta y pídele al mesero 🙂</p>}

      {datos.cuenta?.items.length > 0 && (
        <section className="tarjeta publico-cuenta">
          <div className="fila-titulo"><h3>Tu cuenta</h3><strong>{pesos(datos.cuenta.total)}</strong></div>
          {datos.cuenta.items.map((i, k) => (
            <div key={k} className="fila-negocio">
              <span className="crece">{i.cantidad}× {i.nombre}{i.opciones && <small className="tenue"> · {textoOpciones(i.opciones)}</small>}</span>
              <span className={`etiqueta ${i.estado === 'listo' ? 'verde' : i.estado === 'por_confirmar' ? 'amarilla' : ''}`}>{ESTADO[i.estado] || i.estado}</span>
            </div>
          ))}
          {datos.cuenta.anticipo > 0 && <small className="tenue">Anticipo de tu reserva: {pesos(datos.cuenta.anticipo)} (se descuenta al pagar)</small>}
          {datos.cuenta.consumo_minimo > 0 && <small className="tenue">Consumo mínimo de la mesa: {pesos(datos.cuenta.consumo_minimo)}</small>}
        </section>
      )}

      <nav className="publico-categorias">
        <button className={`chip ${!categoria ? 'activo' : ''}`} onClick={() => setCategoria(null)}>Todo</button>
        {datos.categorias.map(c => (
          <button key={c.id} className={`chip ${categoria === c.id ? 'activo' : ''}`} onClick={() => setCategoria(c.id)}>{c.nombre}</button>
        ))}
      </nav>

      {grupos.map(g => (
        <section key={g.id} className="carta-grupo">
          <h2>{g.nombre}</h2>
          {g.items.map(tarjetaItem)}
        </section>
      ))}
      {!categoria && sinCategoria.length > 0 && <section className="carta-grupo"><h2>Otros</h2>{sinCategoria.map(tarjetaItem)}</section>}
      {datos.items.length === 0 && <p className="tenue centrado">La carta se está actualizando. Pregúntale al mesero.</p>}

      {datos.pedidos_qr && !dom && (
        <div className="publico-llamar">
          <button className="boton" onClick={() => llamar('mesero')}><Bell size={16} /> Llamar al mesero</button>
          <button className="boton" onClick={() => llamar('cuenta')}><Receipt size={16} /> Pedir la cuenta</button>
        </div>
      )}
      <p className="publico-pie">Hecho con YoniWork</p>

      {nCarrito > 0 && !verCarrito && (
        <button className="publico-carrito" onClick={() => setVerCarrito(true)}>
          <ShoppingBag size={18} /> Ver pedido ({nCarrito}) <b>{pesos(totalCarrito)}</b>
        </button>
      )}
      {aviso && <div className="publico-aviso" role="status">{aviso}</div>}

      {verCarrito && (
        <div className="hoja-fondo" onClick={() => setVerCarrito(false)}>
          <div className="hoja" onClick={e => e.stopPropagation()}>
            <div className="hoja-titulo">
              <h2>Tu pedido</h2>
              <button className="icono" onClick={() => setVerCarrito(false)} aria-label="Cerrar"><X size={20} /></button>
            </div>
            {lineas.map(x => (
              <div key={x.clave} className="carrito-linea">
                <div className="fila">
                  <div className="crece">
                    <strong>{x.item.nombre}</strong>
                    {x.opciones && <small className="opciones-item">{textoOpciones(x.opciones)}</small>}
                  </div>
                  <div className="contador">
                    <button onClick={() => sumar(x.clave, -1)} aria-label="Menos"><Minus size={16} /></button>
                    <span>{x.cantidad}</span>
                    <button onClick={() => sumar(x.clave, 1)} aria-label="Más"><Plus size={16} /></button>
                  </div>
                </div>
                <input className="campo" placeholder="Nota (ej. sin hielo)" value={x.notas || ''} maxLength={200}
                  onChange={e => setCarrito(c => ({ ...c, [x.clave]: { ...c[x.clave], notas: e.target.value } }))} />
              </div>
            ))}
            {dom ? (
              <div className="datos-cliente">
                <h3>¿A dónde lo llevamos?</h3>
                {[['nombre', 'Tu nombre', 'text'], ['telefono', 'Celular (WhatsApp)', 'tel'], ['direccion', 'Dirección (barrio, casa, cómo llegar)', 'text'], ['notas', 'Algo más (opcional)', 'text']].map(([k, ph, t]) => (
                  <input key={k} className="campo" type={t} placeholder={ph} value={misDatos[k] || ''} maxLength={k === 'direccion' ? 180 : 60}
                    onChange={e => setMisDatos(d => ({ ...d, [k]: e.target.value }))} />
                ))}
                <div className="segmentos dos">
                  {[['efectivo', 'Pago en efectivo'], ['transferencia', 'Transferencia']].map(([k, t]) => (
                    <button key={k} className={`segmento ${(misDatos.pago || 'efectivo') === k ? 'activo' : ''}`} onClick={() => setMisDatos(d => ({ ...d, pago: k }))}>{t}</button>
                  ))}
                </div>
                <p className="tenue">Te escribimos por WhatsApp para confirmar el pedido{misDatos.pago === 'transferencia' ? ' y pasarte la cuenta para la transferencia' : ''}.</p>
              </div>
            ) : <p className="tenue">Un mesero confirma tu pedido y lo carga a la cuenta de la mesa. Pagas al final.</p>}
            <button className="boton exito grande" onClick={enviar} disabled={enviando || !lineas.length}>
              <Send size={16} /> {enviando ? 'Enviando…' : `Enviar pedido · ${pesos(totalCarrito)}`}
            </button>
          </div>
        </div>
      )}

      {eligiendo && (
        <ElegirPlato plato={eligiendo} generales={generalesDe(eligiendo, datos)} publico textoBoton="Agregar al pedido" alCerrar={() => setEligiendo(null)} alAgregar={agregarElegido} />
      )}

      {fotoGrande && (
        <div className="hoja-fondo" onClick={() => setFotoGrande(null)}>
          <div className="hoja foto-grande" onClick={e => e.stopPropagation()}>
            <img src={fotoGrande.foto_url} alt={fotoGrande.nombre} />
            <div className="hoja-titulo">
              <h2>{fotoGrande.nombre}</h2>
              <button className="icono" onClick={() => setFotoGrande(null)} aria-label="Cerrar"><X size={20} /></button>
            </div>
            {fotoGrande.descripcion && <p className="tenue">{fotoGrande.descripcion}</p>}
            <strong className="carta-precio">{fotoGrande.disponible ? precioDe(fotoGrande) : 'Agotado'}</strong>
            {puedePedir && fotoGrande.disponible && (
              <button className="boton primario grande" onClick={() => { agregar(fotoGrande); setFotoGrande(null) }}>
                <Plus size={16} /> Agregar al pedido
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
