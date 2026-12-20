import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Eye, Copy, Share2, Camera, Trash2, Gamepad2, ImagePlus, Check } from 'lucide-react'
import Cabecera from '../componentes/Cabecera'
import { useDatos, pedir } from '../servicios/api'
import { achicarFoto } from '../servicios/fotos'

// La carta pública del negocio: el enlace para ver y compartir, el diseño
// (portada, logo, horario, redes) y la zona de juegos para los clientes.
// Yoni elige el negocio; el encargado ve el suyo.
const CAMPOS = [
  ['eslogan', 'Frase de bienvenida', 'Ej. Sabor de pueblo en el parque principal', 120],
  ['horario', 'Horario', 'Ej. Abierto todos los días de 7:30 a. m. a 8:00 p. m.', 120],
  ['direccion', 'Dirección', 'Ej. Parque principal, Concepción', 140],
  ['telefono', 'Teléfono', 'Ej. 312 813 15 61', 30],
  ['whatsapp', 'WhatsApp (solo números)', 'Ej. 3128131561', 20],
  ['instagram', 'Instagram (sin @)', 'Ej. rte.el.mirador.concepcion', 60],
  ['facebook', 'Facebook', 'Nombre de la página', 80],
  ['mensaje', 'Mensaje destacado', 'Ej. Atendemos grupos y eventos', 200],
]
const CAMPOS_DOMICILIO = [
  ['domicilio_costo', 'Costo del domicilio (vacío = gratis)', 'Ej. 3.000', 9],
  ['domicilio_zona', 'Hasta dónde llevan', 'Ej. Casco urbano de Concepción', 120],
  ['domicilio_tiempo', 'Cuánto se demora', 'Ej. 30 a 45 minutos', 40],
]
const TEMAS = [['mirador', 'Pueblo', 'Verde oliva, madera y sillas de colores'], ['claro', 'Claro', 'Blanco y azul de la app'], ['noche', 'Noche', 'Oscuro con neón, para la disco']]

export default function CartaJuegos({ usuario }) {
  const esAdmin = usuario.rol === 'admin'
  const esMesero = usuario.rol === 'mesero' // comparte la carta y canjea premios; el diseño lo cambia el encargado
  const navegar = useNavigate()
  const { datos: negocios } = useDatos('/negocios')
  const [elegido, setElegido] = useState(null)
  const id = esAdmin ? elegido || negocios?.[0]?.id : usuario.negocio_id
  const [info, setInfo] = useState(null)
  const [form, setForm] = useState({})
  const [aviso, setAviso] = useState('')
  const [guardando, setGuardando] = useState(false)

  const avisar = t => { setAviso(t); setTimeout(() => setAviso(''), 2600) }
  async function cargar() {
    if (!id) return
    try {
      const r = await pedir('GET', `/carta?negocio_id=${id}`)
      setInfo(r)
      setForm(Object.fromEntries([...CAMPOS, ...CAMPOS_DOMICILIO].map(([k]) => [k, r.carta[k] ? String(r.carta[k]) : '']).concat([['tema', r.carta.tema]])))
    } catch (e) { avisar(e.message) }
  }
  useEffect(() => { setInfo(null); cargar() }, [id])

  const enlace = info ? `${location.origin}/carta/${info.carta.carta_token}` : ''
  async function copiar() {
    try { await navigator.clipboard.writeText(enlace); avisar('Enlace copiado') } catch { prompt('Copia el enlace:', enlace) }
  }
  function compartir() {
    const texto = `Mira la carta de ${info.negocio.nombre} 👉 ${enlace}`
    if (navigator.share) navigator.share({ title: info.negocio.nombre, text: texto, url: enlace }).catch(() => {})
    else window.open(`https://wa.me/?text=${encodeURIComponent(texto)}`, '_blank')
  }
  async function guardar() {
    setGuardando(true)
    try {
      const carta = await pedir('PUT', '/carta', { negocio_id: id, ...form })
      setInfo(i => ({ ...i, carta }))
      avisar('Carta guardada')
    } catch (e) { avisar(e.message) } finally { setGuardando(false) }
  }
  async function subir(tipo, archivo) {
    if (!archivo) return
    try {
      const imagen = await achicarFoto(archivo, tipo === 'portada' ? 1400 : 500, 0.82, tipo === 'logo')
      const carta = await pedir('PUT', `/carta/imagen/${tipo}`, { negocio_id: id, imagen })
      setInfo(i => ({ ...i, carta }))
      avisar(tipo === 'portada' ? 'Portada lista' : 'Logo listo')
    } catch (e) { avisar(e.message) }
  }
  async function quitar(tipo) {
    try {
      const carta = await pedir('DELETE', `/carta/imagen/${tipo}?negocio_id=${id}`)
      setInfo(i => ({ ...i, carta }))
    } catch (e) { avisar(e.message) }
  }

  return (
    <>
      <Cabecera titulo="Carta y juegos" alVolver={() => navegar('/mas')} />
      {esAdmin && (
        <div className="chips desplazable">
          {(negocios || []).map(n => (
            <button key={n.id} className={`chip cuenta ${id === n.id ? 'activo' : ''}`} style={{ '--color': n.color }} onClick={() => setElegido(n.id)}>{n.nombre}</button>
          ))}
        </div>
      )}
      {!info ? <p className="tenue centrado">Cargando…</p> : (
        <div className="carta-admin">
          <section className="tarjeta">
            <h3>Enlace de la carta · solo para ver</h3>
            <p className="tenue">Para ver el menú y los juegos, sin pedir. Compártelo por Instagram o ponlo en un afiche. Los QR de las mesas también son solo para ver: el pedido lo toma el mesero. No cambia nunca.</p>
            <code className="enlace-carta">{enlace}</code>
            <div className="botones-carta">
              <a className="boton" href={enlace} target="_blank" rel="noreferrer"><Eye size={16} /> Ver</a>
              <button className="boton" onClick={copiar}><Copy size={16} /> Copiar</button>
              <button className="boton primario" onClick={compartir}><Share2 size={16} /> Compartir</button>
            </div>
          </section>

          {info.negocio.tipo !== 'discoteca' && <EnlaceDomicilio negocioId={id} nombre={info.negocio.nombre} avisar={avisar} />}

          {!esMesero && <><section className="tarjeta">
            <h3>Portada y logo</h3>
            <div className="carta-portada-prev" style={info.carta.portada_url ? { backgroundImage: `url(${info.carta.portada_url})` } : undefined}>
              {!info.carta.portada_url && <span><ImagePlus size={28} /> Sin portada</span>}
              <div className="carta-logo-prev">{info.carta.logo_url ? <img src={info.carta.logo_url} alt="" /> : <span>Logo</span>}</div>
            </div>
            <div className="botones-carta">
              <label className="boton"><Camera size={16} /> Portada<input type="file" accept="image/*" hidden onChange={e => subir('portada', e.target.files[0])} /></label>
              <label className="boton"><Camera size={16} /> Logo<input type="file" accept="image/*" hidden onChange={e => subir('logo', e.target.files[0])} /></label>
              {info.carta.portada_url && <button className="boton" onClick={() => quitar('portada')} aria-label="Quitar portada"><Trash2 size={16} /> Portada</button>}
              {info.carta.logo_url && <button className="boton" onClick={() => quitar('logo')} aria-label="Quitar logo"><Trash2 size={16} /> Logo</button>}
            </div>
            <small className="tenue">La portada se ve mejor horizontal: una foto del local, de las sillas de colores o de un plato.</small>
          </section>

          <section className="tarjeta">
            <h3>Estilo</h3>
            <div className="temas-carta">
              {TEMAS.map(([k, t, d]) => (
                <button key={k} className={`tema-carta tema-${k} ${form.tema === k ? 'activo' : ''}`} onClick={() => setForm(f => ({ ...f, tema: k }))}>
                  <span className="muestra" />{form.tema === k && <Check size={14} className="marca" />}
                  <strong>{t}</strong><small>{d}</small>
                </button>
              ))}
            </div>
            <h3>Datos que se muestran</h3>
            {CAMPOS.map(([k, t, ph, max]) => (
              <label key={k} className="campo-etiqueta">
                <span>{t}</span>
                <input className="campo" value={form[k] || ''} placeholder={ph} maxLength={max} onChange={e => setForm(f => ({ ...f, [k]: e.target.value }))} />
              </label>
            ))}
            {info.negocio.tipo !== 'discoteca' && <>
              <h3>Domicilios</h3>
              {CAMPOS_DOMICILIO.map(([k, t, ph, max]) => (
                <label key={k} className="campo-etiqueta">
                  <span>{t}</span>
                  <input className="campo" value={k === 'domicilio_costo' && form[k] ? Number(String(form[k]).replace(/\D/g, '')).toLocaleString('es-CO') : form[k] || ''}
                    inputMode={k === 'domicilio_costo' ? 'numeric' : undefined} placeholder={ph} maxLength={max}
                    onChange={e => setForm(f => ({ ...f, [k]: k === 'domicilio_costo' ? e.target.value.replace(/\D/g, '') : e.target.value }))} />
                </label>
              ))}
              <small className="tenue">El costo se suma solo a cada domicilio (se puede quitar en la cuenta si ese no se cobra).</small>
            </>}
            <button className="boton primario grande" onClick={guardar} disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar la carta'}</button>
          </section></>}

          <AdminJuegos soloCanjear={esMesero} negocioId={id} token={info.carta.carta_token} avisar={avisar} />
        </div>
      )}
      {aviso && <div className="publico-aviso" role="status">{aviso}</div>}
    </>
  )
}

// Zona de juegos: encender/apagar, premio semanal, entregar premios y moderar el podio.
function AdminJuegos({ soloCanjear, negocioId, token, avisar }) {
  const [datos, setDatos] = useState(null)
  const [descripcion, setDescripcion] = useState('')
  const [codigo, setCodigo] = useState('')
  const [canjeado, setCanjeado] = useState(null)
  const [verTodos, setVerTodos] = useState(false)
  const q = `negocio_id=${negocioId}`

  async function cargar() {
    try {
      const r = await pedir('GET', `/juegos/admin?${q}`)
      setDatos(r); setDescripcion(r.premio.descripcion || '')
    } catch (e) { avisar(e.message) }
  }
  useEffect(() => { cargar() }, [negocioId])
  const accion = async (fn, ok) => { try { const r = await fn(); if (ok) avisar(typeof ok === 'function' ? ok(r) : ok); cargar(); return r } catch (e) { avisar(e.message) } }

  if (!datos) return null
  const { premio, recientes, ganadores } = datos
  const lista = verTodos ? recientes : recientes.slice(0, 12)
  return (
    <section className="tarjeta">
      <h3><Gamepad2 size={18} /> Zona de juegos</h3>
      {!soloCanjear && <label className="interruptor">
        <input type="checkbox" checked={datos.juegos_activos}
          onChange={() => accion(() => pedir('PUT', `/juegos/admin/activos?${q}`, { activos: !datos.juegos_activos }), datos.juegos_activos ? 'Juegos apagados' : 'Juegos encendidos')} />
        Mostrar los juegos en la carta
      </label>}
      <p className="tenue">Memoria, culebrita, atrapa la fruta, toque rápido, cálculo, tres en raya (también entre dos celulares), dominó, reloj de ajedrez, anotador de cartas, tiro al blanco y ping pong. Salen en la carta mientras esperan el pedido.</p>
      {datos.juegos_activos && <a className="boton" href={`/carta/${token}/juegos`} target="_blank" rel="noreferrer"><Eye size={16} /> Ver los juegos</a>}

      <h4>🎁 Premio para el campeón de la semana</h4>
      <p className="tenue">Quien quede primero en el podio semanal de cada juego gana. En su celular le sale un código que muestra en caja.</p>
      {soloCanjear ? <p>{premio.activo ? <>Premio de esta semana: <b>{premio.descripcion}</b></> : 'No hay premio activo.'}</p> : <>
      <input className="campo" maxLength={120} placeholder="Ej. Un jugo natural gratis" value={descripcion} onChange={e => setDescripcion(e.target.value)} />
      <div className="botones-carta">
        {premio.activo
          ? <>
              <button className="boton" onClick={() => accion(() => pedir('PUT', `/juegos/admin/premio?${q}`, { activo: true, descripcion }), 'Premio guardado')}>Guardar</button>
              <button className="boton" onClick={() => accion(() => pedir('PUT', `/juegos/admin/premio?${q}`, { activo: false, descripcion }), 'Premio apagado')}>Apagar</button>
            </>
          : <button className="boton primario" disabled={!descripcion.trim()} onClick={() => accion(() => pedir('PUT', `/juegos/admin/premio?${q}`, { activo: true, descripcion }), 'Premio activado')}>Activar premio</button>}
      </div>
      {premio.activo && <p className="etiqueta verde">Activo: los clientes lo ven en la zona de juegos</p>}
      </>}

      <h4>🎟️ Entregar un premio</h4>
      <form className="fila" onSubmit={async e => {
        e.preventDefault()
        setCanjeado(null)
        const r = await accion(() => pedir('POST', `/juegos/admin/canjear?${q}`, { codigo }))
        if (r) { setCanjeado(r); setCodigo('') }
      }}>
        <input className="campo crece" placeholder="Código del cliente" value={codigo} maxLength={12} autoCapitalize="characters" onChange={e => setCodigo(e.target.value.toUpperCase())} />
        <button className="boton primario" disabled={codigo.trim().length < 4}>Validar</button>
      </form>
      {canjeado && <p className="aviso">✅ Válido. Entrega el premio a <strong>{canjeado.avatar} {canjeado.nombre}</strong>, campeón de {canjeado.juego} con {canjeado.puntaje.toLocaleString('es-CO')} puntos.</p>}
      {ganadores.map(g => (
        <div key={g.id} className="fila-negocio">
          <span>{g.avatar}</span>
          <span className="crece"><strong>{g.nombre}</strong> <small className="tenue">{g.juego_nombre} · semana del {new Date(`${g.semana}T12:00:00`).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' })}</small></span>
          <span className={`etiqueta ${g.premio_canjeado_en ? '' : 'amarilla'}`}>{g.premio_canjeado_en ? 'Entregado' : 'Pendiente'}</span>
        </div>
      ))}

      {!soloCanjear && <>
      <h4>🛡️ Moderar el podio</h4>
      {recientes.length === 0 ? <p className="tenue">Todavía nadie ha guardado puntajes.</p> : lista.map(p => (
        <div key={p.id} className={`fila-negocio ${p.oculto ? 'tenue' : ''}`}>
          <span>{p.avatar}</span>
          <span className="crece"><strong>{p.nombre}</strong> <small className="tenue">{p.juego_nombre} · {p.puntaje.toLocaleString('es-CO')} pts</small></span>
          {p.oculto
            ? <button className="chip mini" onClick={() => accion(() => pedir('PUT', `/juegos/admin/puntajes/${p.id}?${q}`, { oculto: false }), 'Visible otra vez')}>Mostrar</button>
            : <>
                <button className="chip mini" onClick={() => accion(() => pedir('PUT', `/juegos/admin/puntajes/${p.id}?${q}`, { oculto: true }), 'Oculto del podio')}>Ocultar</button>
                <button className="chip mini" title="Oculta todos los puntajes con este nombre" onClick={() => accion(() => pedir('PUT', `/juegos/admin/puntajes/${p.id}?${q}`, { oculto: true, todos_del_nombre: true }), r => `${r.afectados} ocultos`)}>Nombre</button>
              </>}
        </div>
      ))}
      {recientes.length > 12 && <button className="boton" onClick={() => setVerTodos(v => !v)}>{verTodos ? 'Ver menos' : `Ver los ${recientes.length}`}</button>}
      </>}
    </section>
  )
}

// El otro enlace: el de domicilios, que SÍ recibe pedidos. Es para mandarlo
// por WhatsApp a quien escribe pidiendo: ve el menú del día, arma su pedido
// con sus datos y llega "por confirmar" a Pedidos.
function EnlaceDomicilio({ negocioId, nombre, avisar }) {
  const [enlace, setEnlace] = useState('')
  useEffect(() => {
    pedir('POST', '/caja/domicilios/enlace', { negocio_id: negocioId })
      .then(r => setEnlace(`${location.origin}/d/${r.token}`)).catch(() => setEnlace(''))
  }, [negocioId])
  if (!enlace) return null
  const texto = `🛵 Haz tu pedido a domicilio en ${nombre}: mira el menú del día y pide aquí 👉 ${enlace}`
  return (
    <section className="tarjeta">
      <h3>🛵 Enlace para pedir a domicilio</h3>
      <p className="tenue">Este sí recibe pedidos. Mándalo por WhatsApp a quien escribe para pedir: ve el menú del día, elige, deja su dirección y te llega a Pedidos para confirmar. Con el menú del día escrito se manda solo desde Caja → Domicilios → Menú del día.</p>
      <code className="enlace-carta">{enlace}</code>
      <div className="botones-carta">
        <a className="boton" href={enlace} target="_blank" rel="noreferrer"><Eye size={16} /> Ver</a>
        <button className="boton" onClick={async () => { try { await navigator.clipboard.writeText(enlace); avisar('Enlace copiado') } catch { prompt('Copia el enlace:', enlace) } }}><Copy size={16} /> Copiar</button>
        <a className="boton whatsapp" href={`https://wa.me/?text=${encodeURIComponent(texto)}`} target="_blank" rel="noreferrer"><Share2 size={16} /> WhatsApp</a>
      </div>
    </section>
  )
}
