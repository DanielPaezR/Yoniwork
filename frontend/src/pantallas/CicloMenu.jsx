// Ciclo del menú del día: los encargados (o Yoni) arman los días del ciclo
// con lo que trae cada plato. Cada día que abren avanza un día; aquí se ve
// qué toca hoy y hasta cuándo alcanza el ciclo.
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus, Trash2, Repeat, Copy, ChevronDown, ChevronUp } from 'lucide-react'
import Cabecera from '../componentes/Cabecera'
import PlatosDeHoy from '../componentes/PlatosDeHoy'
import { useDatos, pedir, sesion } from '../servicios/api'
import { negocioCaja } from '../servicios/caja'
import { fechaLarga, hoy } from '../utils/formato'

const platoVacio = () => ({ nombre: '', incluye: '' })

export default function CicloMenu() {
  const navegar = useNavigate()
  const usuario = sesion.usuario()
  const { datos: negocios } = useDatos('/negocios')
  const restaurantes = (negocios || []).filter(n => n.tipo !== 'discoteca')
  const [elegido, setElegido] = useState(null)
  const negocioId = usuario?.negocio_id || elegido || Number(negocioCaja()) || restaurantes[0]?.id || null
  const { datos, recargar } = useDatos(negocioId ? `/menu-ciclo?negocio_id=${negocioId}` : null)
  const [form, setForm] = useState(null) // { inicio, salta_domingo, dias: [{ platos }] }
  const [abierto, setAbierto] = useState(null)
  const [guardando, setGuardando] = useState(false)
  const [cambiado, setCambiado] = useState(false)

  // Cuando llegan los datos se arma el formulario (o uno nuevo con 1 día).
  useEffect(() => {
    if (!datos || cambiado) return
    const c = datos.ciclo
    setForm(c
      ? { inicio: c.inicio, salta_domingo: c.salta_domingo, dias: c.dias.map(d => ({ platos: d.platos.length ? d.platos : [platoVacio()] })) }
      : { inicio: datos.hoy || hoy(), salta_domingo: false, dias: [{ platos: [platoVacio(), platoVacio()] }] })
    if (c?.dia_hoy && abierto === null) setAbierto(c.dia_hoy - 1)
    else if (!c && abierto === null) setAbierto(0)
  }, [datos])

  const cambiar = f => { setCambiado(true); setForm(x => f(x)) }
  const ponerPlato = (d, p, cambio) => cambiar(x => ({
    ...x, dias: x.dias.map((dia, i) => (i !== d ? dia : { platos: dia.platos.map((pl, j) => (j === p ? { ...pl, ...cambio } : pl)) })),
  }))

  // Fechas que cubre lo que está en pantalla (igual que el servidor).
  const fechas = []
  if (form) {
    for (let f = form.inicio; fechas.length < form.dias.length;) {
      const dom = new Date(f + 'T12:00:00Z').getUTCDay() === 0
      if (!(form.salta_domingo && dom)) fechas.push(f)
      f = new Date(new Date(f + 'T12:00:00Z').getTime() + 86400000).toISOString().slice(0, 10)
    }
  }
  const hoyIso = datos?.hoy || hoy()
  const fin = fechas[fechas.length - 1]
  const faltan = fechas.filter(f => f > hoyIso).length

  async function guardar() {
    setGuardando(true)
    try {
      await pedir('PUT', '/menu-ciclo', { negocio_id: negocioId, ...form })
      setCambiado(false); recargar()
    } catch (e) { alert(e.message === 'Sin conexión' ? 'Necesitas señal para guardar el ciclo.' : e.message) }
    setGuardando(false)
  }
  async function repetir() {
    if (!confirm('El mismo ciclo vuelve a empezar después del último día. ¿Repetirlo?')) return
    try { await pedir('POST', '/menu-ciclo/repetir', { negocio_id: negocioId }); setCambiado(false); recargar() } catch (e) { alert(e.message) }
  }

  return (
    <>
      <Cabecera titulo="Menú del día" ayuda="ciclo" alVolver={() => navegar(-1)} />
      {!usuario?.negocio_id && restaurantes.length > 1 && (
        <div className="chips">
          {restaurantes.map(n => (
            <button key={n.id} className={`chip cuenta ${n.id === negocioId ? 'activo' : ''}`} style={{ '--color': n.color }}
              onClick={() => { setElegido(n.id); setCambiado(false); setForm(null); setAbierto(null) }}>{n.nombre}</button>
          ))}
        </div>
      )}
      {negocioId && (
        <section className="tarjeta" key={negocioId}>
          <h2>Platos de hoy</h2>
          <PlatosDeHoy negocioId={negocioId} alCambiar={recargar} />
        </section>
      )}
      {!form && <p className="tenue">Cargando…</p>}
      {form && (
        <>
          <h2>Ciclo (opcional)</h2>
          <p className="tenue pequeño">Si lo armas, cada día salen solos los platos que tocan. Lo que marques arriba manda solo por hoy.</p>
          <section className={`tarjeta ciclo-estado ${fin && fin < hoyIso ? 'vencido' : faltan <= 2 ? 'por-acabar' : ''}`}>
            {fin && fin >= hoyIso ? (
              <>
                <strong>Cubre hasta el {fechaLarga(fin)}</strong>
                <span>{faltan === 0 ? 'Hoy es el último día del ciclo' : faltan === 1 ? 'Falta 1 día después de hoy' : `Faltan ${faltan} días después de hoy`}</span>
              </>
            ) : fin ? (
              <><strong>El ciclo terminó el {fechaLarga(fin)}</strong><span>Repítelo o cambia el día en que empieza.</span></>
            ) : <strong>Arma los días del ciclo</strong>}
            {datos?.ciclo && fin && <button className="boton chico" onClick={repetir}><Repeat size={14} /> Repetir el ciclo</button>}
          </section>

          <section className="tarjeta">
            <label className="campo-etiquetado">
              <span>Empieza el</span>
              <input type="date" className="campo" value={form.inicio} onChange={e => cambiar(x => ({ ...x, inicio: e.target.value }))} />
            </label>
            <label className="interruptor-fila">
              <input type="checkbox" checked={form.salta_domingo} onChange={e => cambiar(x => ({ ...x, salta_domingo: e.target.checked }))} />
              <span>Los domingos no cuentan (no hay menú del día)</span>
            </label>
          </section>

          {form.dias.map((d, i) => {
            const esHoy = fechas[i] === hoyIso
            const abiertoAqui = abierto === i
            const resumen = d.platos.filter(p => p.nombre.trim()).map(p => p.nombre).join(' · ') || 'Sin platos todavía'
            return (
              <section key={i} className={`tarjeta ciclo-dia ${esHoy ? 'hoy' : ''} ${fechas[i] < hoyIso ? 'pasado' : ''}`}>
                <button className="ciclo-dia-cabeza" onClick={() => setAbierto(abiertoAqui ? -1 : i)}>
                  <b className="ciclo-num">{i + 1}</b>
                  <span className="crece">
                    <strong>{esHoy ? 'Hoy · ' : ''}{fechaLarga(fechas[i])}</strong>
                    {!abiertoAqui && <small>{resumen}</small>}
                  </span>
                  {abiertoAqui ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                </button>
                {abiertoAqui && (
                  <div className="ciclo-platos">
                    {d.platos.map((p, j) => (
                      <div key={j} className="ciclo-plato">
                        <div className="fila">
                          <input className="campo crece" placeholder={j === 0 ? 'Plato (ej. Sopa, Pollo sudado)' : 'Plato'} value={p.nombre} maxLength={80}
                            onChange={e => ponerPlato(i, j, { nombre: e.target.value })} />
                          <button className="icono" aria-label="Quitar plato"
                            onClick={() => cambiar(x => ({ ...x, dias: x.dias.map((dia, k) => (k !== i ? dia : { platos: dia.platos.filter((_, m) => m !== j) })) }))}>
                            <Trash2 size={16} />
                          </button>
                        </div>
                        <input className="campo" placeholder="Qué incluye (ej. arroz, papa, ensalada y jugo)" value={p.incluye} maxLength={200}
                          onChange={e => ponerPlato(i, j, { incluye: e.target.value })} />
                      </div>
                    ))}
                    <div className="fila">
                      <button className="boton chico" onClick={() => cambiar(x => ({ ...x, dias: x.dias.map((dia, k) => (k !== i ? dia : { platos: [...dia.platos, platoVacio()] })) }))}>
                        <Plus size={14} /> Plato
                      </button>
                      <button className="boton chico" onClick={() => { cambiar(x => ({ ...x, dias: [...x.dias.slice(0, i + 1), { platos: d.platos.map(p => ({ ...p })) }, ...x.dias.slice(i + 1)] })); setAbierto(i + 1) }}>
                        <Copy size={14} /> Duplicar día
                      </button>
                      {form.dias.length > 1 && (
                        <button className="boton chico peligro" onClick={() => { if (confirm(`¿Quitar el día ${i + 1}?`)) { cambiar(x => ({ ...x, dias: x.dias.filter((_, k) => k !== i) })); setAbierto(-1) } }}>
                          <Trash2 size={14} /> Quitar día
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </section>
            )
          })}
          <button className="boton grande" onClick={() => { cambiar(x => ({ ...x, dias: [...x.dias, { platos: [platoVacio(), platoVacio()] }] })); setAbierto(form.dias.length) }}>
            <Plus size={16} /> Agregar día {form.dias.length + 1}
          </button>
          {(cambiado || !datos?.ciclo) && (
            <div className="barra-guardar">
              <button className="boton primario grande" disabled={guardando || !cambiado} onClick={guardar}>
                {guardando ? 'Guardando…' : 'Guardar el ciclo'}
              </button>
            </div>
          )}
        </>
      )}
    </>
  )
}
