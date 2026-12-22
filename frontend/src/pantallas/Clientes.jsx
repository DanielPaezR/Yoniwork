import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Search, UserPlus, ChevronRight, MessageCircle, Pencil, HandCoins, Plus, X, ChevronDown } from 'lucide-react'
import Cabecera from '../componentes/Cabecera'
import BotonesFoto from '../componentes/BotonesFoto'
import { Hoja } from '../componentes/InventarioHojas'
import { DetalleCuenta } from '../componentes/DetalleCuenta'
import { buscarClientes } from '../componentes/ElegirCliente'
import { useDatos, usePendientes, pedir, escribir, uuid, sesion } from '../servicios/api'
import { negocioCaja } from '../servicios/caja'
import { pesos, aNumero, conPuntos, fechaHora } from '../utils/formato'

const FORMA = { efectivo: 'en efectivo', transferencia: 'por transferencia', tarjeta: 'con tarjeta' }
const sinSenal = e => alert(e.message === 'Sin conexión' ? 'Necesitas señal para esto.' : e.message)

// Clientes y fiados: quién debe, cuánto, sus abonos y su historia.
export default function Clientes() {
  const esAdmin = sesion.usuario()?.rol === 'admin'
  const { datos: negocios } = useDatos('/negocios')
  const [negocioId, setNegocioId] = useState(negocioCaja())
  const id = negocioId || negocios?.[0]?.id || null
  const negocio = negocios?.find(n => n.id === id)
  const { datos, error, recargar } = useDatos(id ? `/clientes?negocio_id=${id}` : null)
  const [params, setParams] = useSearchParams()
  const abierto = params.get('c')
  const abrir = c => setParams(c ? { c } : {}, { replace: !c })
  const [buscar, setBuscar] = useState('')
  const [nuevo, setNuevo] = useState(false)

  const lista = datos || []
  const deben = lista.filter(c => c.saldo > 0.5).sort((a, b) => b.saldo - a.saldo)
  const alDia = lista.filter(c => c.saldo <= 0.5)
  const fila = c => (
    <button key={c.id} className="movimiento" onClick={() => abrir(c.id)}>
      <div className="crece"><strong>{c.nombre}</strong>
        <small>{c.saldo > 0.5 ? (c.ultimo_abono ? `Último abono: ${fechaHora(c.ultimo_abono)}` : `Fiado: ${fechaHora(c.ultimo_fiado)}`) : c.telefono || 'Al día'}</small></div>
      <span className={c.saldo > 0.5 ? 'negativo' : 'tenue'}>{c.saldo > 0.5 ? pesos(c.saldo) : '✓'}</span>
      <ChevronRight size={16} className="tenue" />
    </button>
  )

  return (
    <>
      <Cabecera titulo="Clientes y fiados" ayuda="clientes" />
      {esAdmin && (
        <div className="chips desplazable">
          {(negocios || []).map(n => (
            <button key={n.id} className={`chip cuenta ${id === n.id ? 'activo' : ''}`} style={{ '--color': n.color }}
              onClick={() => { localStorage.setItem('negocio_caja', n.id); setNegocioId(n.id) }}>{n.nombre}</button>
          ))}
        </div>
      )}
      <section className="tarjeta total-fiado">
        <small className="tenue">Les deben en total</small>
        <strong>{pesos(deben.reduce((a, c) => a + c.saldo, 0))}</strong>
        <small className="tenue">{deben.length === 1 ? '1 cliente debe' : `${deben.length} clientes deben`}</small>
      </section>
      <div className="buscador"><Search size={16} /><input placeholder="Buscar nombre o teléfono" value={buscar} onChange={e => setBuscar(e.target.value)} /></div>
      <button className="boton primario grande" onClick={() => setNuevo(true)}><UserPlus size={16} /> Cliente nuevo</button>
      {!datos && <p className="tenue">{error || 'Cargando…'}</p>}
      {datos && !lista.length && <p className="tenue centrado">Todavía no hay clientes. Se crean aquí o al cobrar con «Fiado».</p>}
      {[['Deben', deben], ['Al día', alDia]].map(([t, l]) => {
        const v = buscarClientes(l, buscar)
        return v.length > 0 && <section key={t} className="tarjeta"><h3>{t} · {v.length}</h3>{v.map(fila)}</section>
      })}
      {nuevo && <EditarCliente negocioId={id} otros={lista} alCerrar={() => setNuevo(false)} alGuardar={c => { setNuevo(false); recargar(); if (c?.id) abrir(c.id) }} />}
      {abierto && <Cliente key={abierto} id={abierto} esAdmin={esAdmin} negocio={negocio} otros={lista} alCerrar={() => { abrir(null); recargar() }} />}
    </>
  )
}

function EditarCliente({ negocioId, cliente, otros = [], alCerrar, alGuardar, alQuitar }) {
  const [f, setF] = useState({ nombre: cliente?.nombre || '', telefono: cliente?.telefono || '', notas: cliente?.notas || '' })
  const [deuda, setDeuda] = useState(0)
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')
  const [ids] = useState(() => [uuid(), uuid()]) // si se corta la señal y se reintenta, no se duplica
  const campo = (k, extra) => <input className="campo" value={f[k]} onChange={e => setF(x => ({ ...x, [k]: e.target.value }))} {...extra} />
  const repetido = otros.find(c => c.id !== cliente?.id && c.nombre.trim().toLowerCase() === f.nombre.trim().toLowerCase())
  async function guardar() {
    setEnviando(true); setError('')
    try {
      if (cliente) { await pedir('PUT', `/clientes/${cliente.id}`, f); return alGuardar() }
      const c = await pedir('POST', '/clientes', { ...f, negocio_id: negocioId, client_uuid: ids[0] })
      if (deuda > 0) await pedir('POST', `/clientes/${c.id}/deuda`, { monto: deuda, client_uuid: ids[1] })
      alGuardar(c)
    } catch (e) { setError(e.message === 'Sin conexión' ? 'Necesitas señal para guardar.' : e.message) } finally { setEnviando(false) }
  }
  return (
    <Hoja titulo={cliente ? 'Editar cliente' : 'Cliente nuevo'} alCerrar={alCerrar}>
      {campo('nombre', { placeholder: 'Nombre y apellido', maxLength: 80, autoFocus: !cliente })}
      {campo('telefono', { placeholder: 'Teléfono (para recordarle por WhatsApp)', inputMode: 'tel', maxLength: 30 })}
      {campo('notas', { placeholder: 'Nota (opcional): dónde trabaja, quién lo recomienda…', maxLength: 300 })}
      {repetido && <p className="aviso">Ya hay un cliente «{repetido.nombre}». Si es otra persona, ponle el apellido o un apodo.</p>}
      {!cliente && <label className="campo-fila"><span>¿Ya debía algo? <small className="tenue">(del cuaderno, opcional)</small></span>
        <input className="campo" inputMode="numeric" placeholder="0" value={conPuntos(deuda)} onChange={e => setDeuda(aNumero(e.target.value))} /></label>}
      {error && <p className="error">{error}</p>}
      <button className="boton primario grande" disabled={enviando || !f.nombre.trim()} onClick={guardar}>{enviando ? 'Guardando…' : 'Guardar'}</button>
      {alQuitar && <button className="boton peligro grande" onClick={alQuitar}>Quitar de la lista</button>}
    </Hoja>
  )
}

function Cliente({ id, esAdmin, negocio, otros, alCerrar }) {
  const { datos: c, error, recargar } = useDatos(`/clientes/${id}`)
  const enCola = usePendientes().filter(p => p.ruta === `/clientes/${id}/abonos` && !p.error)
  const [hoja, setHoja] = useState(null)
  const [foto, setFoto] = useState(null)
  const cerrarHoja = () => setHoja(null)
  if (!c) return <Hoja titulo="Cliente" alCerrar={alCerrar}><p className="tenue">{error || 'Cargando…'}</p></Hoja>

  const debe = c.saldo > 0.5
  const tel = (c.telefono || '').replace(/\D/g, '')
  const texto = `Hola ${c.nombre.split(' ')[0]}, te escribimos de ${negocio?.nombre || 'el negocio'}. Tu cuenta pendiente va en ${pesos(c.saldo)}. ¡Gracias!`

  async function anular(m) {
    if (!confirm(`¿Anular ${m.tipo === 'abono' ? 'este abono' : m.tipo === 'ajuste' ? 'este ajuste' : 'esta deuda'} de ${pesos(m.monto)}?`)) return
    try { await pedir('POST', `/clientes/${c.id}/movimientos/${m.id}/anular`, {}); recargar() } catch (e) { sinSenal(e) }
  }
  async function quitar() {
    if (!confirm(`¿Quitar a ${c.nombre} de la lista?`)) return
    try { await pedir('POST', `/clientes/${c.id}/quitar`, {}); alCerrar() } catch (e) { sinSenal(e) }
  }
  async function verFoto(f) {
    setFoto('cargando')
    try { setFoto((await pedir('GET', `/caja/comprobantes/${f}`)).imagen) } catch (e) { setFoto(null); sinSenal(e) }
  }
  // Igual que el servidor: solo se ofrece anular lo que se puede.
  const anulable = m => !m.anulado && !m.cuenta_id && (m.tipo === 'fiado' || (m.tipo === 'ajuste' || m.directo ? esAdmin : m.turno_estado === 'abierto'))

  return (
    <>
      <Hoja titulo={c.nombre} alCerrar={alCerrar}>
        <div className="total-cobro">
          <small>{debe ? 'Debe' : 'Está al día'}</small>
          <strong className={debe ? 'negativo' : 'positivo'}>{pesos(c.saldo)}</strong>
          {(c.telefono || c.notas) && <small className="tenue">{[c.telefono, c.notas].filter(Boolean).join(' · ')}</small>}
        </div>
        {enCola.length > 0 && <p className="aviso">Hay {enCola.length === 1 ? 'un abono' : `${enCola.length} abonos`} por {pesos(enCola.reduce((a, p) => a + p.cuerpo.monto, 0))} sin enviar. Se descuenta cuando vuelva la señal.</p>}
        {debe && <button className="boton exito grande" onClick={() => setHoja('abono')}><HandCoins size={18} /> Registrar abono</button>}
        <div className="fila acciones-cliente">
          {debe && tel.length >= 10 && <a className="boton chico" target="_blank" rel="noreferrer" href={`https://wa.me/${tel.length === 10 ? '57' + tel : tel}?text=${encodeURIComponent(texto)}`}><MessageCircle size={14} /> Recordarle</a>}
          <button className="boton chico" onClick={() => setHoja('deuda')}><Plus size={14} /> Deuda de antes</button>
          <button className="boton chico" onClick={() => setHoja('editar')}><Pencil size={14} /> Editar</button>
        </div>
        <h3>Historia</h3>
        {!c.movimientos.length && <p className="tenue pequeño">Cuando le fíen al cobrar una cuenta, aparece aquí con sus platos.</p>}
        {c.movimientos.map(m => {
          const suma = m.tipo === 'fiado'
          const titulo = suma ? (m.cuenta_id ? `${m.domicilio ? '🛵 ' : ''}${/^\d+$/.test(m.donde) ? 'Mesa ' : ''}${m.donde}` : m.nota) : m.tipo === 'ajuste' ? 'Ajuste de Yoni' : `Abono ${FORMA[m.metodo]}`
          const detalle = [fechaHora(m.creado_en), m.usuario?.split(' ')[0], !suma && m.nota, m.directo && 'lo recibió Yoni', m.anulado && 'ANULADO'].filter(Boolean).join(' · ')
          const cabeza = <>
            <span className="crece"><strong>{titulo}</strong><small>{detalle}</small></span>
            <strong className={suma ? 'negativo' : 'positivo'}>{suma ? '+' : '−'}{pesos(m.monto)}</strong>
          </>
          return m.cuenta_id && m.items ? (
            <details key={m.id} className="detalle-fila">
              <summary>{cabeza}<ChevronDown size={16} className="tenue" /></summary>
              <DetalleCuenta items={m.items} descuento={m.descuento} anticipo={m.anticipo} pagos={m.pagos || []} />
            </details>
          ) : (
            <div key={m.id} className={`detalle-fila fila-cliente ${m.anulado ? 'anulado' : ''}`}>
              {cabeza}
              {m.fotos.map(f => <button key={f} className="chip mini" onClick={() => verFoto(f)}>📷</button>)}
              {anulable(m) && <button className="icono" onClick={() => anular(m)} aria-label={`Anular ${titulo} ${pesos(m.monto)}`}><X size={16} /></button>}
            </div>
          )
        })}
      </Hoja>
      {hoja === 'abono' && <Abono cliente={c} esAdmin={esAdmin} alCerrar={cerrarHoja} alGuardar={() => { cerrarHoja(); recargar() }} />}
      {hoja === 'deuda' && <DeudaAntes cliente={c} alCerrar={cerrarHoja} alGuardar={() => { cerrarHoja(); recargar() }} />}
      {hoja === 'editar' && <EditarCliente cliente={c} otros={otros} alCerrar={cerrarHoja} alGuardar={() => { cerrarHoja(); recargar() }} alQuitar={debe ? null : quitar} />}
      {foto && (
        <div className="foto-grande" onClick={() => setFoto(null)}>
          {foto === 'cargando' ? <p>Cargando…</p> : <img src={foto} alt="Comprobante" />}
          <button className="icono" aria-label="Cerrar foto"><X size={24} /></button>
        </div>
      )}
    </>
  )
}

const Monto = ({ valor, alCambiar }) => (
  <div className="monto-grande">
    <span>$</span>
    <input autoFocus inputMode="numeric" placeholder="0" value={conPuntos(valor)} aria-label="Valor"
      style={{ width: `${Math.max(1, conPuntos(valor).length) + 0.5}ch` }} onChange={e => alCambiar(aNumero(e.target.value))} />
  </div>
)

function DeudaAntes({ cliente, alCerrar, alGuardar }) {
  const [monto, setMonto] = useState(0)
  const [nota, setNota] = useState('')
  const [id] = useState(uuid)
  const [enviando, setEnviando] = useState(false)
  async function guardar() {
    setEnviando(true)
    try { await pedir('POST', `/clientes/${cliente.id}/deuda`, { monto, nota, client_uuid: id }); alGuardar() } catch (e) { sinSenal(e) } finally { setEnviando(false) }
  }
  return (
    <Hoja titulo="Deuda de antes" alCerrar={alCerrar}>
      <p className="tenue">Lo que {cliente.nombre} ya debía y está en el cuaderno. No cuenta como venta de hoy. Lo de hoy se fía desde «Cobrar».</p>
      <Monto valor={monto} alCambiar={setMonto} />
      <input className="campo" placeholder="Nota (opcional)" value={nota} maxLength={200} onChange={e => setNota(e.target.value)} />
      <button className="boton primario grande" disabled={enviando || !monto} onClick={guardar}>Sumar {monto ? pesos(monto) : ''} a su cuenta</button>
    </Hoja>
  )
}

function Abono({ cliente, esAdmin, alCerrar, alGuardar }) {
  const [monto, setMonto] = useState(0)
  const [metodo, setMetodo] = useState('efectivo')
  const [directo, setDirecto] = useState(false)
  const [nota, setNota] = useState('')
  const [fotos, setFotos] = useState([])
  const [id] = useState(uuid)
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)
  const queda = cliente.saldo - monto

  async function guardar() {
    setEnviando(true); setError('')
    try {
      const r = await escribir(`/clientes/${cliente.id}/abonos`, { negocio_id: cliente.negocio_id, monto, metodo, nota, directo, client_uuid: id }, { descripcion: `Abono de ${cliente.nombre} ${pesos(monto)}` })
      if (metodo === 'transferencia') {
        try { for (const imagen of fotos) await escribir(`/clientes/abonos/${id}/comprobante`, { imagen }, { descripcion: `Comprobante del abono de ${cliente.nombre}` }) }
        catch (e) { alert(`El abono quedó guardado, pero la foto no: ${e.message}\n\n${esAdmin ? 'Puedes subirla en Caja → Transferencias.' : 'Mándasela a Yoni por WhatsApp.'}`) }
      }
      if (r.pendiente) alert('Sin señal: el abono se envía solo cuando vuelva.')
      alGuardar()
    } catch (e) { setError(e.message) } finally { setEnviando(false) }
  }
  return (
    <Hoja titulo={`Abono de ${cliente.nombre}`} alCerrar={alCerrar}>
      <Monto valor={monto} alCambiar={setMonto} />
      <div className="chips centro">
        <button className={`chip ${monto === cliente.saldo ? 'activo' : ''}`} onClick={() => setMonto(cliente.saldo)}>Todo lo que debe · {pesos(cliente.saldo)}</button>
      </div>
      {monto > 0 && <p className={queda < -0.5 ? 'error' : 'tenue centrado'}>{queda < -0.5 ? `Solo debe ${pesos(cliente.saldo)}` : queda <= 0.5 ? '🎉 Queda al día' : <>Queda debiendo <b>{pesos(queda)}</b></>}</p>}
      <h3>¿Cómo pagó?</h3>
      <div className="chips">
        {[['efectivo', 'Efectivo'], ['transferencia', 'Transferencia'], ['tarjeta', 'Tarjeta (Bold)'], ...(esAdmin ? [['ajuste', 'No pagó: bajar la deuda']] : [])].map(([k, t]) => (
          <button key={k} className={`chip ${metodo === k ? 'activo' : ''}`} onClick={() => setMetodo(k)}>{t}</button>
        ))}
      </div>
      {metodo === 'transferencia' && (
        <div className="comprobante">
          <p>Foto del comprobante <small className="tenue">(opcional)</small></p>
          {fotos.length > 0 && <div className="comprobante-fotos">{fotos.map((f, i) => (
            <span key={i}><img src={f} alt={`Comprobante ${i + 1}`} /><button onClick={() => setFotos(x => x.filter((_, j) => j !== i))} aria-label="Quitar foto"><X size={14} /></button></span>))}</div>}
          {fotos.length < 10 && <BotonesFoto otra={fotos.length > 0} alTener={f => setFotos(x => [...x, f])} />}
        </div>
      )}
      {esAdmin && metodo !== 'ajuste' && (
        <div className="segmentos dos">
          <button className={`segmento ${!directo ? 'activo' : ''}`} onClick={() => setDirecto(false)}>Entró a la caja</button>
          <button className={`segmento ${directo ? 'activo' : ''}`} onClick={() => setDirecto(true)}>Lo recibí yo</button>
        </div>
      )}
      <input className="campo" placeholder={metodo === 'ajuste' ? '¿Por qué se baja la deuda?' : 'Nota (opcional)'} value={nota} maxLength={200} onChange={e => setNota(e.target.value)} />
      <p className="tenue pequeño">{metodo === 'ajuste' ? 'Baja la deuda sin que entre plata: un error, un regalo o algo que ya no van a cobrar.'
        : directo ? 'Va directo a Finanzas. No cuenta en el cierre de la caja.' : 'Entra a la caja de hoy y sale en el cierre.'}</p>
      {error && <p className="error">{error}</p>}
      <button className="boton exito grande" disabled={enviando || !(monto > 0) || queda < -0.5} onClick={guardar}>
        {enviando ? 'Guardando…' : metodo === 'ajuste' ? `Bajar ${pesos(monto)}` : `Guardar abono ${monto ? pesos(monto) : ''}`}</button>
    </Hoja>
  )
}
