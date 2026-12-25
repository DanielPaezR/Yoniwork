// Lo que ve el cliente al escanear el QR de su mesa. No necesita cuenta ni
// instalar nada. Si el negocio recibe pedidos por QR, arma su pedido, lo
// envía a la barra (un mesero lo confirma), llama al mesero o pide la cuenta.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import { Plus, Minus, ShoppingBag, Bell, Receipt, X, Send, PartyPopper, Clock, MapPin, MessageCircle, Instagram, Facebook, Phone, Gamepad2, ChevronRight } from 'lucide-react'
import { uuid } from '../servicios/api'
import { pesos } from '../utils/formato'
import { tieneOpciones, textoOpciones, claveLinea, generalesDe, porTipoDia, nombreMenu } from '../servicios/platos'
import HoraEntrega, { horaPasada } from '../componentes/HoraEntrega'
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
  // /carta/… = carta para ver (enlace fijo para redes), sin pedir.
  const dom = location.pathname.startsWith('/d/')
  const soloVer = location.pathname.startsWith('/carta/')
  const ruta = soloVer ? `/carta/${token}` : dom ? `/domicilio/${token}` : `/mesa/${token}`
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
  const [inicialEleg, setInicialEleg] = useState({})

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
    if (datos) document.title = soloVer ? `${datos.negocio.nombre} · Carta` : dom ? `${datos.negocio.nombre} · Domicilios` : `${datos.negocio.nombre} · Mesa ${datos.mesa.nombre}`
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
  const c = datos.carta || {}
  // Domicilio: costo del envío (si lo recoge en el local, no se cobra).
  const entrega = misDatos.entrega === 'recoger' ? 'recoger' : 'domicilio'
  const envio = dom && entrega === 'domicilio' ? Number(c.domicilio_costo) || 0 : 0
  const totalConEnvio = totalCarrito + envio
  const pagaCon = Number(String(misDatos.paga_con || '').replace(/\D/g, '')) || 0
  const dato = (k, v) => setMisDatos(d => ({ ...d, [k]: v }))
  function faltaDato() {
    if (!misDatos.nombre?.trim()) return 'Escribe tu nombre'
    if ((misDatos.telefono || '').replace(/\D/g, '').length < 10) return 'Escribe tu celular completo (10 números)'
    if (entrega === 'domicilio' && !misDatos.direccion?.trim()) return 'Escribe la dirección'
    if (entrega === 'domicilio' && !misDatos.barrio?.trim()) return 'Escribe el barrio o la vereda'
    if (horaPasada(misDatos.para_cuando)) return 'La hora de entrega que escogiste ya pasó. Escoge otra.'
    if ((misDatos.pago || 'efectivo') === 'efectivo' && pagaCon && pagaCon < totalConEnvio) return `Con ${pesos(pagaCon)} no alcanza: el total es ${pesos(totalConEnvio)}`
    return ''
  }
  const sumar = (clave, d) => setCarrito(c => {
    const cant = Math.max(0, (c[clave]?.cantidad || 0) + d)
    const n = { ...c, [clave]: { ...c[clave], cantidad: cant } }
    if (!cant) delete n[clave]
    return n
  })
  const simple = i => claveLinea({ menu_item_id: i.id })
  // Sin opciones se suma directo; con opciones se abre para elegir.
  function agregar(i, inicial = {}) {
    setInicialEleg(inicial)
    if (tieneOpciones(i, generalesDe(i, datos))) return setEligiendo(i)
    const k = simple(i)
    setCarrito(c => ({ ...c, [k]: { menu_item_id: i.id, ...c[k], cantidad: (c[k]?.cantidad || 0) + 1 } }))
  }
  function agregarElegido(l) {
    const k = claveLinea({ ...l, notas: '' })
    setCarrito(c => ({ ...c, [k]: { ...l, notas: l.notas || c[k]?.notas || '', cantidad: (c[k]?.cantidad || 0) + l.cantidad } }))
    setEligiendo(null)
    setAviso(`${l.dia?.sopa || l.dia?.seco || l.plato_dia || l.nombre} agregado al pedido`)
  }
  const enCarrito = i => lineas.filter(x => x.item.id === i.id).reduce((a, x) => a + x.cantidad, 0)
  const hayDe = i => (i.presentaciones || []).filter(p => !p.agotado)
  const precioDe = i => (i.presentaciones?.length > 1 && hayDe(i).length ? `${hayDe(i).length > 1 ? 'desde ' : ''}${pesos(Math.min(...hayDe(i).map(p => p.precio)))}` : pesos(i.precio))
  const grupos = datos.categorias
    .map(c => ({ ...c, items: datos.items.filter(i => i.categoria_id === c.id) }))
  const sinCategoria = datos.items.filter(i => !datos.categorias.some(c => c.id === i.categoria_id))

  async function enviar() {
    setEnviando(true)
    try {
      if (dom) {
        const falta = faltaDato()
        if (falta) throw new Error(falta)
      }
      const r = await api('POST', `${ruta}/pedido`, {
        client_uuid: uuid(),
        items: lineas.map(x => ({ menu_item_id: x.item.id, cantidad: x.cantidad, notas: x.notas, dia: x.dia, plato_dia: x.plato_dia, seco: x.seco, presentacion_id: x.presentacion_id, elegidas: x.elegidas, sin: x.sin, extras: x.extras, adiciones: x.adiciones, bebida: x.bebida })),
        ...(dom ? { ...misDatos, entrega, pago: misDatos.pago || 'efectivo', paga_con: (misDatos.pago || 'efectivo') === 'efectivo' ? misDatos.paga_con : null } : {}),
      })
      setCarrito({})
      setVerCarrito(false)
      if (dom) {
        try { localStorage.setItem('mis_datos_domicilio', JSON.stringify({ ...misDatos, notas: '', paga_con: '', para_cuando: '' })) } catch {}
        setListo({ total: r.total, envio: r.envio, lineas, entrega, hora: misDatos.para_cuando })
        dato('para_cuando', '')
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

  // Lo que se puede escoger en cada plato, para verlo antes de pedir:
  // presentaciones (con su precio si cambia), opciones (proteína, sabor…),
  // adiciones con precio y la bebida del día que trae.
  function detallesCarta(i) {
    const lista = []
    const pres = i.presentaciones || []
    if (pres.length > 1) {
      const distintos = new Set(hayDe(i).map(p => p.precio)).size > 1
      lista.push({ titulo: 'Elige', opciones: hayDe(i).map(p => (distintos ? `${p.nombre} ${pesos(p.precio)}` : p.nombre)) })
    }
    const grupos = new Map()
    for (const g of i.ingredientes || []) {
      if (g.tipo !== 'opcion' || g.agotado) continue
      const k = (g.grupo || 'Opción').trim()
      if (!grupos.has(k)) grupos.set(k, [])
      grupos.get(k).push(g.precio > 0 ? `${g.nombre} (+${pesos(g.precio)})` : g.nombre)
    }
    for (const [titulo, opciones] of grupos) lista.push({ titulo, opciones })
    const extras = (i.ingredientes || []).filter(g => g.tipo === 'extra' && g.precio > 0)
    if (extras.length) lista.push({ titulo: 'Adiciones', opciones: extras.map(g => `${g.nombre} +${pesos(g.precio)}`) })
    if (i.bebidas?.length) lista.push({ titulo: 'Bebida del día', opciones: i.bebidas })
    return lista
  }

  // Hoy: un acceso directo por cada plato del menú del día (abre el plato ya escogido).
  const menuPartes = datos.items.find(i => i.disponible && i.partes_dia)
  const hoy = datos.items.filter(i => i.disponible && i.platos_dia?.length)
    .flatMap(i => (i.partes_dia ? [] : i.platos_dia.map(pd => ({ item: i, plato: pd, inicial: { plato_dia: pd.nombre } }))))
    // … y los de la carta que van fijos todos los días (la sopa fija ya sale al armar el menú).
    .concat(datos.items.filter(i => i.disponible && i.fijo_dia && !i.platos_dia?.length && !(menuPartes && i.fijo_dia_tipo === 'sopa')).map(i => ({ item: i, plato: { nombre: i.nombre, incluye: i.descripcion, tipo: i.fijo_dia_tipo }, fijo: true })))
  const enCarritoDia = (i, nombre) => Object.values(carrito).filter(l => l.menu_item_id === i.id && l.plato_dia === nombre).reduce((a, l) => a + (l.cantidad || 0), 0)
  const tarjetaHoy = ({ item: i, plato: pd, fijo, inicial }) => {
    const n = fijo ? enCarrito(i) : enCarritoDia(i, pd.nombre)
    return (
    <div key={i.id + pd.nombre} className="carta-item carta-hoy">
      <div className="crece">
        <strong>{pd.nombre}</strong>
        {pd.incluye && <small>{pd.incluye}</small>}
        {pd.secos?.length > 0 && <small className="carta-opciones"><b>Seco:</b> {pd.secos.join(' · ')}</small>}
        {i.bebidas?.length > 0 && <small className="carta-opciones"><b>Bebida:</b> {i.bebidas.join(' · ')}</small>}
        <span className="carta-precio">{precioDe(i)}</span>
      </div>
      {puedePedir && (
        <button className="carta-agregar" onClick={() => agregar(i, fijo ? {} : inicial)} aria-label={`Agregar ${pd.nombre}`}>
          <Plus size={18} />{n > 0 && <b className="insignia">{n}</b>}
        </button>
      )}
    </div>
  )}

  // Menú del día: una sola tarjeta; la sopa y el seco se escogen al tocarla.
  const tarjetaArmar = i => (
    <div className="carta-item carta-hoy">
      <div className="crece">
        <strong>Arma tu menú del día</strong>
        {i.partes_dia.completos?.length > 0 && <small className="carta-opciones"><b>🍱 Completo:</b> {i.partes_dia.completos.map(nombreMenu).join(' · ')}</small>}
        {i.partes_dia.sopas.some(x => !x.de_menu) && <small className="carta-opciones"><b>🍲 Sopa:</b> {i.partes_dia.sopas.filter(x => !x.de_menu).map(x => x.nombre).join(' · ')}</small>}
        {i.partes_dia.secos.some(x => !x.de_menu) && <small className="carta-opciones"><b>🍽️ Seco:</b> {i.partes_dia.secos.filter(x => !x.de_menu).map(x => x.nombre).join(' · ')}</small>}
        {i.partes_dia.seco_incluye && <small className="carta-opciones"><b>🍚 El seco trae:</b> {i.partes_dia.seco_incluye.toLowerCase()}</small>}
        {i.bebidas?.length > 0 && <small className="carta-opciones"><b>Bebida:</b> {i.bebidas.join(' · ')}</small>}
        <span className="carta-precio">{precioDe(i)}</span>
      </div>
      {puedePedir && <button className="carta-agregar" onClick={() => agregar(i)} aria-label="Armar el menú del día"><Plus size={18} />{enCarrito(i) > 0 && <b className="insignia">{enCarrito(i)}</b>}</button>}
    </div>
  )

  const tarjetaItem = i => (
    <div key={i.id} className={`carta-item ${i.disponible ? '' : 'agotado'} ${i.foto_url ? 'con-foto' : ''}`}>
      <div className="crece">
        <strong>{i.nombre}</strong>
        {i.descripcion && <small>{i.descripcion}</small>}
        {i.disponible && detallesCarta(i).map(d => (
          <small key={d.titulo} className="carta-opciones"><b>{d.titulo}:</b> {d.opciones.map((o, k) => <span key={k}>{k > 0 && ' · '}<span className="sin-partir">{o}</span></span>)}</small>
        ))}
        <span className="carta-precio">{i.disponible ? precioDe(i) : 'Agotado'}</span>
      </div>
      {i.foto_url && (
        <button className="carta-foto" onClick={() => setFotoGrande(i)} aria-label={`Ver foto de ${i.nombre}`}>
          <img src={i.foto_url} alt="" loading="lazy" />
        </button>
      )}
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
    <div className={`publico carta-tema-${c.tema || 'claro'}`} style={{ '--marca': datos.negocio.color }}>
      <header className={`carta-hero ${c.portada_url ? 'con-portada' : ''}`} style={c.portada_url ? { backgroundImage: `url(${c.portada_url})` } : undefined}>
        <div className="carta-hero-contenido">
          {c.logo_url
            ? <img className="carta-logo" src={c.logo_url} alt="" />
            : <span className="carta-logo carta-logo-letra">{datos.negocio.nombre.replace(/^(el|la|los|las)\s+/i, '').charAt(0)}</span>}
          <h1>{datos.negocio.nombre}</h1>
          {c.eslogan && <p className="carta-eslogan">{c.eslogan}</p>}
          <span className="carta-modo">{soloVer ? 'Nuestra carta' : dom ? '🛵 Pedido a domicilio' : <>Mesa {datos.mesa.nombre}{datos.mesa.zona ? ` · ${datos.mesa.zona}` : ''}</>}</span>
        </div>
      </header>
      <div className="carta-sillas" aria-hidden="true"><i /><i /><i /><i /><i /><i /></div>

      {(c.horario || c.direccion || c.whatsapp || c.telefono || c.instagram || c.facebook) && (
        <div className="carta-info">
          {c.horario && <span><Clock size={15} /> {c.horario}</span>}
          {c.direccion && <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(datos.negocio.nombre + ' ' + c.direccion)}`} target="_blank" rel="noreferrer"><MapPin size={15} /> {c.direccion}</a>}
          <div className="carta-redes">
            {c.whatsapp && <a href={`https://wa.me/57${c.whatsapp.replace(/^57/, '')}`} target="_blank" rel="noreferrer" aria-label="WhatsApp"><MessageCircle size={18} /></a>}
            {c.telefono && <a href={`tel:${c.telefono.replace(/\s/g, '')}`} aria-label="Llamar"><Phone size={18} /></a>}
            {c.instagram && <a href={`https://instagram.com/${c.instagram}`} target="_blank" rel="noreferrer" aria-label="Instagram"><Instagram size={18} /></a>}
            {c.facebook && <a href={`https://www.facebook.com/search/top?q=${encodeURIComponent(c.facebook)}`} target="_blank" rel="noreferrer" aria-label="Facebook"><Facebook size={18} /></a>}
          </div>
        </div>
      )}
      {c.mensaje && <p className="carta-mensaje">✨ {c.mensaje}</p>}
      {c.juegos && c.carta_token && (
        <Link className="carta-juegos" to={`/carta/${c.carta_token}/juegos`} onClick={() => { try { sessionStorage.setItem('juegos-volver', location.pathname) } catch {} }}>
          <span className="carta-juegos-icono"><Gamepad2 size={24} /></span>
          <span className="crece"><strong>¿Mientras esperas?</strong><small>Juega, entra al podio y gana premios</small></span>
          <ChevronRight size={20} />
        </Link>
      )}

      {listo && (
        <section className="tarjeta publico-listo">
          <h2>¡Recibimos tu pedido! 🙌</h2>
          <p>{listo.lineas.map(x => `${x.cantidad}× ${x.item.nombre}`).join(', ')}</p>
          <p>Total {pesos(listo.total)}{listo.envio > 0 ? ` (incluye ${pesos(listo.envio)} del domicilio)` : ''}{misDatos.pago === 'transferencia' ? ' · pagas por transferencia' : listo.entrega === 'recoger' ? ' · pagas al recoger' : ' · pagas en efectivo al recibir'}.</p>
          <p>{listo.entrega === 'recoger' ? '🛍️ Lo recoges en el local' : `🛵 Va para ${[misDatos.direccion, misDatos.barrio].filter(Boolean).join(', ')}`} · {(listo.hora || 'Lo antes posible').toLowerCase()}</p>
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

      {(hoy.length > 0 || menuPartes) && (
        <section className="carta-grupo carta-grupo-hoy">
          <h2><span>Hoy</span></h2>
          <p className="tenue pequeño">Los platos del menú del día. Toca el que quieras.</p>
          {menuPartes && tarjetaArmar(menuPartes)}
          {porTipoDia(hoy, x => x.plato.tipo).map(g => <div key={g.k}><h3 className="hoy-tipo">{g.titulo}</h3>{g.lista.map(tarjetaHoy)}</div>)}
        </section>
      )}

      {datos.categorias.length > 1 && (
        <nav className="publico-categorias">
          {datos.categorias.map(k => (
            <button key={k.id} className={`chip ${categoria === k.id ? 'activo' : ''}`}
              onClick={() => { setCategoria(k.id); document.getElementById(`cat-${k.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }}>{k.nombre}</button>
          ))}
        </nav>
      )}

      {grupos.map(g => (
        <section key={g.id} id={`cat-${g.id}`} className="carta-grupo">
          <h2><span>{g.nombre}</span></h2>
          {g.items.map(tarjetaItem)}
        </section>
      ))}
      {sinCategoria.length > 0 && <section className="carta-grupo"><h2>Otros</h2>{sinCategoria.map(tarjetaItem)}</section>}
      {datos.items.length === 0 && <p className="tenue centrado">La carta se está actualizando.{soloVer ? '' : ' Pregúntale al mesero.'}</p>}

      {datos.llamar_qr && !dom && !soloVer && (
        <div className="publico-llamar">
          <button className="boton" onClick={() => llamar('mesero')}><Bell size={16} /> Llamar al mesero</button>
          <button className="boton" onClick={() => llamar('cuenta')}><Receipt size={16} /> Pedir la cuenta</button>
        </div>
      )}
      <footer className="publico-pie">
        <strong>{datos.negocio.nombre}</strong>
        {c.direccion && <span>{c.direccion}</span>}
        {soloVer && c.whatsapp && <a className="boton primario" href={`https://wa.me/57${c.whatsapp.replace(/^57/, '')}`} target="_blank" rel="noreferrer"><MessageCircle size={16} /> Pedir por WhatsApp</a>}
        {datos.items?.some(i => i.foto_credito) && <small>Imágenes de referencia. Fotos de bebidas: <a href="https://world.openfoodfacts.org" target="_blank" rel="noreferrer">Open Food Facts</a> (<a href="https://creativecommons.org/licenses/by-sa/3.0/deed.es" target="_blank" rel="noreferrer">CC BY-SA</a>), con el fondo cambiado.</small>}
        <small>Hecho con BossUp</small>
      </footer>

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
                <h3>📍 Lugar de entrega</h3>
                <div className="segmentos dos">
                  {[['domicilio', '🛵 A domicilio'], ['recoger', '🛍️ Lo recojo']].map(([k, t]) => (
                    <button key={k} className={`segmento ${entrega === k ? 'activo' : ''}`} onClick={() => dato('entrega', k)}>{t}</button>
                  ))}
                </div>
                {entrega === 'domicilio' && (c.domicilio_zona || c.domicilio_tiempo) && (
                  <p className="tenue pequeño">{[c.domicilio_zona && `Llevamos a: ${c.domicilio_zona}`, c.domicilio_tiempo && `Tarda ${c.domicilio_tiempo}`].filter(Boolean).join(' · ')}</p>
                )}
                {entrega === 'recoger' && c.direccion && <p className="tenue pequeño">Lo recoges en {c.direccion}.</p>}
                {entrega === 'domicilio' && (
                  <>
                    <input className="campo" autoComplete="street-address" placeholder="Dirección * (ej. Calle 20 # 18-15, casa 2)" value={misDatos.direccion || ''} maxLength={180} onChange={e => dato('direccion', e.target.value)} />
                    <input className="campo" placeholder="Barrio o vereda *" value={misDatos.barrio || ''} maxLength={80} onChange={e => dato('barrio', e.target.value)} />
                    <input className="campo" placeholder="Punto de referencia (ej. casa azul junto a la iglesia)" value={misDatos.referencia || ''} maxLength={200} onChange={e => dato('referencia', e.target.value)} />
                  </>
                )}
                <HoraEntrega valor={misDatos.para_cuando} alCambiar={v => dato('para_cuando', v)} />
                <h3>Tus datos</h3>
                <input className="campo" autoComplete="name" placeholder="Tu nombre *" value={misDatos.nombre || ''} maxLength={60} onChange={e => dato('nombre', e.target.value)} />
                <input className="campo" type="tel" inputMode="tel" autoComplete="tel" placeholder="Celular (WhatsApp) *" value={misDatos.telefono || ''} maxLength={20} onChange={e => dato('telefono', e.target.value)} />
                <h3>¿Cómo pagas?</h3>
                <div className="segmentos dos">
                  {[['efectivo', 'Efectivo'], ['transferencia', 'Transferencia']].map(([k, t]) => (
                    <button key={k} className={`segmento ${(misDatos.pago || 'efectivo') === k ? 'activo' : ''}`} onClick={() => dato('pago', k)}>{t}</button>
                  ))}
                </div>
                {(misDatos.pago || 'efectivo') === 'efectivo' && (
                  <label className="campo-etiqueta">
                    <span>¿Con cuánto pagas? (para llevarte las vueltas)</span>
                    <input className="campo" inputMode="numeric" placeholder={`Ej. ${pesos(Math.ceil(totalConEnvio / 10000) * 10000 || 50000)}`}
                      value={pagaCon ? pagaCon.toLocaleString('es-CO') : ''} onChange={e => dato('paga_con', e.target.value.replace(/\D/g, ''))} />
                    {pagaCon > totalConEnvio && <small className="positivo">Te llevamos {pesos(pagaCon - totalConEnvio)} de vueltas</small>}
                  </label>
                )}
                <input className="campo" placeholder="Algo más (opcional, ej. timbre dañado, llamar al llegar)" value={misDatos.notas || ''} maxLength={200} onChange={e => dato('notas', e.target.value)} />
                <div className="resumen-domicilio">
                  <div><span>Pedido</span><span>{pesos(totalCarrito)}</span></div>
                  {entrega === 'domicilio' && <div><span>Domicilio</span><span>{envio ? pesos(envio) : 'Gratis'}</span></div>}
                  <div className="total"><span>Total</span><strong>{pesos(totalConEnvio)}</strong></div>
                </div>
                <p className="tenue">Te escribimos por WhatsApp para confirmar el pedido{misDatos.pago === 'transferencia' ? ' y pasarte la cuenta para la transferencia' : ''}.</p>
              </div>
            ) : <p className="tenue">Un mesero confirma tu pedido y lo carga a la cuenta de la mesa. Pagas al final.</p>}
            <button className="boton exito grande" onClick={enviar} disabled={enviando || !lineas.length}>
              <Send size={16} /> {enviando ? 'Enviando…' : `Enviar pedido · ${pesos(dom ? totalConEnvio : totalCarrito)}`}
            </button>
          </div>
        </div>
      )}

      {eligiendo && (
        <ElegirPlato plato={eligiendo} inicial={inicialEleg} generales={generalesDe(eligiendo, datos)} publico textoBoton="Agregar al pedido" alCerrar={() => setEligiendo(null)} alAgregar={agregarElegido} />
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
