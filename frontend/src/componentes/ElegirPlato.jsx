// Hoja para pedir un plato con su presentación, lo que se le quita, las
// adiciones, notas y cantidad. La usan el mesero (en la cuenta) y el cliente
// (en el menú QR).
import { useMemo, useState } from 'react'
import { Minus, Plus, X } from 'lucide-react'
import { armar, ingredientesDe, presentacionDe, gruposDe, porTipoDia, precioPartes, completoDe, nombreMenu } from '../servicios/platos'
import { pesos } from '../utils/formato'

const NOTAS_RAPIDAS = ['Sin sal', 'Poco picante', 'Bien asado', 'Término medio', 'Aparte la salsa']

// inicial = { presentacion_id, sin, extras, adiciones, notas, cantidad, llevar, puesto } (al editar)
// generales = adiciones de la carta (porción de arroz, huevo…) que se pueden sumar.
// puestos = cuántos puestos tiene la mesa (para pasar el plato a otra persona).
// alCambiarPlato = el cliente cambió de opinión: cambiarlo por otro plato.
export default function ElegirPlato({ plato: platoCarta, inicial = {}, generales = [], publico = false, conBebida = publico, repartir = true, aviso = null, textoBoton = 'Agregar', puestos = 0, alAgregar, alQuitar, alCambiarPlato, alCerrar }) {
  // Al cambiar algo ya pedido, su plato del día sigue saliendo aunque ya lo
  // hayan quitado de los de hoy.
  const plato = useMemo(() => {
    const pt = platoCarta.partes_dia
    if (pt) {
      const mas = (lista, n) => (!publico && n && !lista.some(x => x.nombre === n) ? [...lista, { nombre: n, incluye: '', secos: [] }] : lista)
      return { ...platoCarta, partes_dia: { ...pt, sopas: mas(pt.sopas, inicial.dia?.sopa), secos: mas(pt.secos, inicial.dia?.seco) } }
    }
    const lista = platoCarta.platos_dia || []
    if (publico || !inicial.plato_dia || lista.some(x => x.nombre === inicial.plato_dia)) return platoCarta
    return { ...platoCarta, platos_dia: [...lista, { nombre: inicial.plato_dia, incluye: '', secos: inicial.seco ? [inicial.seco] : [] }] }
  }, [platoCarta])
  const [presId, setPresId] = useState(inicial.presentacion_id || presentacionDe(plato)?.id || null)
  const [sin, setSin] = useState(inicial.sin || [])
  const [elegidas, setElegidas] = useState(inicial.elegidas || [])
  const partes = plato.partes_dia
  const [dia, setDia] = useState(inicial.dia || { sopa: null, seco: null })
  const [completo, setCompleto] = useState(() => completoDe(partes, inicial.dia)) // el menú completo escogido
  const delDia = partes ? [] : plato.platos_dia || []
  const [platoDia, setPlatoDia] = useState(delDia.some(x => x.nombre === inicial.plato_dia) ? inicial.plato_dia : delDia.length === 1 ? delDia[0].nombre : null)
  const [seco, setSeco] = useState(partes ? null : inicial.seco || null)
  const secos = delDia.find(x => x.nombre === platoDia)?.secos || []
  const [extras, setExtras] = useState(inicial.extras || [])
  const [adics, setAdics] = useState(inicial.adiciones || [])
  // El mesero anota las bebidas al final del pedido (no con cada plato);
  // aquí solo se muestran al cliente o al cambiar un plato ya enviado.
  const bebidas = conBebida ? plato.bebidas || [] : []
  const [bebida, setBebida] = useState(!publico || (plato.bebidas || []).includes(inicial.bebida) ? inicial.bebida || null : null)
  const [notas, setNotas] = useState(inicial.notas || '')
  const [cantidad, setCantidad] = useState(inicial.cantidad || 1)
  const [llevar, setLlevar] = useState(!!inicial.llevar)
  const [puesto, setPuesto] = useState(inicial.puesto || null)
  const [verPuestos, setVerPuestos] = useState(!!inicial.puesto)
  // Los que solo van dentro de un menú completo no se ofrecen sueltos.
  const sueltos = lista => partes[lista].filter(x => !x.de_menu || x.nombre === dia.sopa || x.nombre === dia.seco)
  const linea = useMemo(() => armar(plato, { dia, plato_dia: platoDia, seco, presentacion_id: presId, elegidas, sin, extras, adiciones: adics, bebida, llevar }, generales), [plato, dia, platoDia, seco, presId, elegidas, sin, extras, adics, bebida, llevar, generales])
  const aplican = ingredientesDe(plato, presId)
  const grupos = gruposDe(plato, presId, sin)
  // Elegir una opción del grupo (reemplaza la que estaba de ese grupo).
  const elegir = (g, id) => setElegidas(l => [...l.filter(x => !g.opciones.some(o => o.id === x)), id])
  // Varios del mismo plato y cada persona quiere una bebida (o un sabor)
  // distinto: se reparte con un contador por opción y al agregar se separa
  // en una línea por opción. Va con la bebida del día o, si no hay, con el
  // único grupo de opciones (sabor de la gaseosa…).
  const objetivo = !repartir ? null
    : bebidas.length ? { tipo: 'bebida', titulo: publico ? '¿Qué bebidas quieren?' : 'Bebidas del día', opciones: bebidas.map(b => ({ k: b, nombre: b })) }
    : grupos.length === 1 ? { tipo: 'grupo', titulo: grupos[0].grupo, grupo: grupos[0], opciones: grupos[0].opciones.filter(o => !o.agotado).map(o => ({ k: o.id, nombre: o.nombre, precio: o.precio })) }
    : null
  const [reparto, setReparto] = useState({})
  const enReparto = !!objetivo && cantidad > 1
  const repartidas = Object.values(reparto).reduce((a, n) => a + n, 0)
  // Al pasar de 1 a varios, lo que ya estaba elegido cuenta como uno.
  const cambiarCantidad = n => {
    if (objetivo && cantidad === 1 && n > 1 && !repartidas) {
      const actual = objetivo.tipo === 'bebida' ? bebida : elegidas.find(id => objetivo.grupo.opciones.some(o => o.id === id))
      if (actual != null) setReparto({ [actual]: 1 })
    }
    if (objetivo && n === 1 && repartidas) {
      const [k] = Object.entries(reparto).find(([, c]) => c > 0) || []
      if (k != null) objetivo.tipo === 'bebida' ? setBebida(k) : elegir(objetivo.grupo, Number(k))
      setReparto({})
    }
    setCantidad(n)
  }
  const sumar = (k, d) => {
    const n = Math.max(0, (reparto[k] || 0) + d)
    setReparto(r => ({ ...r, [k]: n }))
    if (d > 0 && repartidas + 1 > cantidad) setCantidad(c => Math.min(50, c + 1))
  }
  const lineaCon = k => armar(plato, {
    dia, plato_dia: platoDia, seco,
    presentacion_id: presId, sin, extras, adiciones: adics, llevar,
    bebida: objetivo?.tipo === 'bebida' ? k : bebida,
    elegidas: objetivo?.tipo === 'grupo' ? [...elegidas.filter(x => !objetivo.grupo.opciones.some(o => o.id === x)), Number(k)] : elegidas,
  }, generales)
  const repartoFalta = enReparto && repartidas !== cantidad
    ? (repartidas < cantidad ? `Faltan ${cantidad - repartidas} por elegir` : `Elegiste ${repartidas} de ${cantidad}`) : null
  const falta = enReparto
    ? (repartoFalta ? null : linea.faltan.filter(g => g !== objetivo.grupo?.grupo)[0] || null)
    : linea.faltan[0] || (publico && bebidas.length > 0 && !bebida ? 'la bebida' : null)
  const total = enReparto
    ? Object.entries(reparto).reduce((a, [k, n]) => a + (n ? lineaCon(k).precio * n : 0), 0)
    : linea.precio * cantidad
  const quitables = aplican.filter(g => g.tipo === 'quitar')
  const adiciones = aplican.filter(g => g.tipo === 'extra' && g.precio > 0)
  const presentaciones = (plato.presentaciones || []).filter(p => p.precio > 0 || !publico)
  const alterna = (lista, set, id) => set(lista.includes(id) ? lista.filter(x => x !== id) : [...lista, id])
  const notaRapida = n => setNotas(t => (t.toLowerCase().includes(n.toLowerCase()) ? t : t ? `${t}, ${n.toLowerCase()}` : n))

  function agregar() {
    const base = { menu_item_id: plato.id, nombre: plato.nombre, notas: notas.trim() || null, ...(puestos ? { puesto } : {}) }
    if (!enReparto) return alAgregar({ ...linea, ...base, cantidad })
    for (const [k, n] of Object.entries(reparto)) if (n > 0) alAgregar({ ...lineaCon(k), ...base, cantidad: n })
  }

  // Contadores por opción (bebida o sabor) cuando son varios.
  const Reparto = () => (
    <>
      <h3>{objetivo.titulo} <small className={repartoFalta ? 'ep-requerido' : 'ep-listo'}>{repartoFalta || `✓ ${cantidad}`}</small></h3>
      <div className="ep-reparto">
        {objetivo.opciones.map(o => {
          const n = reparto[o.k] || 0
          return (
            <div key={o.k} className={`ep-reparto-fila ${n ? 'activo' : ''}`}>
              <button className="ep-reparto-nombre" onClick={() => sumar(o.k, 1)}>
                {objetivo.tipo === 'bebida' ? '🥤 ' : ''}{o.nombre}{o.precio > 0 && <small> + {pesos(o.precio)}</small>}
              </button>
              <div className="contador">
                <button onClick={() => sumar(o.k, -1)} disabled={!n} aria-label={`Una ${o.nombre} menos`}><Minus size={16} /></button>
                <span>{n}</span>
                <button onClick={() => sumar(o.k, 1)} aria-label={`Una ${o.nombre} más`}><Plus size={16} /></button>
              </div>
            </div>
          )
        })}
      </div>
    </>
  )

  return (
    <div className="hoja-fondo" onClick={alCerrar}>
      <div className="hoja hoja-alta elegir-plato" onClick={e => e.stopPropagation()}>
        <div className="hoja-titulo">
          <h2>{delDia.length === 1 ? delDia[0].nombre : plato.nombre}</h2>
          <button className="icono" onClick={alCerrar} aria-label="Cerrar"><X size={20} /></button>
        </div>
        {publico && plato.descripcion && <p className="tenue">{plato.descripcion}</p>}
        {aviso && <p className="ep-aviso">{aviso}</p>}

        {presentaciones.length > 1 && (
          <div className="ep-presentaciones">
            {presentaciones.map(p => (
              <button key={p.id} disabled={p.agotado && p.id !== inicial.presentacion_id} className={`ep-pres ${p.id === presId ? 'activo' : ''}`} onClick={() => setPresId(p.id)}>
                <strong>{p.nombre}</strong><small>{p.agotado ? 'Agotado' : p.precio > 0 ? pesos(p.precio) : 'Falta precio'}</small>
              </button>
            ))}
          </div>
        )}

        {/* Menú del día: sopa, seco o los dos; tocar otra vez lo quita. */}
        {partes?.completos?.length > 0 && (
          <div>
            <h3>🍱 Menú completo</h3>
            {partes.seco_incluye && <p className="tenue pequeño">🍚 El seco trae {partes.seco_incluye.toLowerCase()}</p>}
            <div className="ep-ingredientes">
              {partes.completos.map(m => {
                const puesto = completo?.sopa === m.sopa && completo?.seco === m.seco
                return (
                  <button key={`${m.sopa}+${m.seco}`} className={`ep-ing elegir ${puesto ? 'activo' : ''}`} onClick={() => { setCompleto(puesto ? null : m); setDia(puesto ? { sopa: '', seco: '' } : { sopa: m.sopa, seco: m.seco }) }}>
                    {nombreMenu(m)}<small> · {pesos(precioPartes(partes, m.sopa, m.seco) || partes.menu || plato.precio)}</small>{m.incluye && <small> · {m.incluye}</small>}
                  </button>
                )
              })}
            </div>
            {/* Solo el menú completo: se le puede quitar la sopa o el seco. */}
            {completo && (
              <div className="ep-ingredientes quitar-parte">
                {[['sopa', 'seco'], ['seco', 'sopa']].map(([k, otra]) => (
                  <button key={k} className={`ep-ing elegir ${dia[k] ? '' : 'activo'}`} aria-pressed={!dia[k]} onClick={() => setDia(dia[k] ? { [k]: '', [otra]: completo[otra] } : { sopa: completo.sopa, seco: completo.seco })}>
                    Sin {k}<small> · {pesos((k === 'sopa' ? precioPartes(partes, null, completo.seco) : precioPartes(partes, completo.sopa, null)) || plato.precio)}</small>
                  </button>
                ))}
                {dia.sopa && partes.secos.filter(x => !x.de_menu).map(x => (
                  <button key={x.nombre} className={`ep-ing elegir ${dia.seco === x.nombre ? 'activo' : ''}`} aria-pressed={dia.seco === x.nombre} onClick={() => setDia({ sopa: completo.sopa, seco: dia.seco === x.nombre ? completo.seco : x.nombre })}>
                    Cambiar seco: {x.nombre}<small> · {pesos(precioPartes(partes, completo.sopa, x.nombre) || partes.menu || plato.precio)}</small>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {partes && !completo && sueltos('sopas').length > 0 && sueltos('secos').length > 0 && <p className="tenue pequeño">Sopa, seco o los dos. Vuelve a tocar para quitar.</p>}
        {partes && !completo && [['sopa', 'sopas', '🍲'], ['seco', 'secos', '🍽️']].map(([k, lista, icono]) => {
          if (!sueltos(lista).length) return null
          const suyos = k === 'seco' ? partes.sopas.find(x => x.nombre === dia.sopa)?.secos || [] : []
          const orden = [...sueltos(lista)].sort((a, b) => suyos.includes(b.nombre) - suyos.includes(a.nombre))
          return (
            <div key={k}>
              <h3>{icono} {publico ? `¿Qué ${k}?` : k === 'sopa' ? 'Sopa' : 'Seco'} <small className="ep-requerido">{dia[k] ? '✓' : ''}</small></h3>
              {k === 'seco' && partes.seco_incluye && !partes.completos?.length && <p className="tenue pequeño">🍚 Trae {partes.seco_incluye.toLowerCase()}</p>}
              <div className="ep-ingredientes">
                {orden.map(x => (
                  <button key={x.nombre} className={`ep-ing elegir ${dia[k] === x.nombre ? 'activo' : ''}`} onClick={() => setDia(d => ({ ...d, [k]: d[k] === x.nombre ? '' : x.nombre }))}>
                    {x.nombre}<small> · {pesos((k === 'sopa' ? precioPartes(partes, x.nombre, null) : precioPartes(partes, null, x.nombre)) || plato.precio)}</small>{x.incluye && <small> · {x.incluye}</small>}
                  </button>
                ))}
              </div>
            </div>
          )
        })}
        {delDia.length > 1 && (
          <div>
            <h3>{publico ? '¿Cuál plato del día?' : 'Plato del día'} <small className="ep-requerido">{platoDia ? '✓' : 'Elige uno'}</small></h3>
            {porTipoDia(delDia).map(t => (<div key={t.k}>
            <small className="hoy-tipo">{t.titulo}</small>
            <div className="ep-ingredientes">
              {t.lista.map(x => (
                <button key={x.nombre} className={`ep-ing elegir ${platoDia === x.nombre ? 'activo' : ''}`} onClick={() => setPlatoDia(x.nombre)}>
                  {x.nombre}{x.incluye && <small> · {x.incluye}</small>}
                </button>
              ))}
            </div></div>))}
          </div>
        )}
        {secos.length > 1 && (
          <div>
            <h3>{publico ? '¿Con qué seco?' : `Seco de ${platoDia}`} <small className="ep-requerido">{linea.seco ? '✓' : 'Elige uno'}</small></h3>
            <div className="ep-ingredientes">
              {secos.map(s => (
                <button key={s} className={`ep-ing elegir ${linea.seco === s ? 'activo' : ''}`} onClick={() => setSeco(s)}>{s}</button>
              ))}
            </div>
          </div>
        )}
        {enReparto && Reparto()}
        {grupos.filter(g => !(enReparto && objetivo.tipo === 'grupo' && objetivo.grupo.grupo === g.grupo)).map(g => {
          const hecho = g.opciones.some(o => elegidas.includes(o.id))
          return (
            <div key={g.grupo}>
              <h3>{publico ? `¿${g.grupo}?` : g.grupo} <small className="ep-requerido">{hecho ? '✓' : 'Elige una'}</small></h3>
              <div className="ep-ingredientes">
                {g.opciones.map(o => (
                  <button key={o.id} disabled={o.agotado && !(inicial.elegidas || []).includes(o.id)} className={`ep-ing elegir ${elegidas.includes(o.id) ? 'activo' : ''}`} onClick={() => elegir(g, o.id)}>
                    {o.nombre}{o.agotado ? <small> · agotado</small> : o.precio > 0 && <small> + {pesos(o.precio)}</small>}
                  </button>
                ))}
              </div>
            </div>
          )
        })}

        {bebidas.length > 0 && !(enReparto && objetivo.tipo === 'bebida') && (
          <>
            <h3>{publico ? '¿Qué bebida quieres?' : 'Bebida del día'} <small className="ep-requerido">{bebida ? '✓' : publico ? 'Elige una' : 'Opcional'}</small></h3>
            <div className="ep-ingredientes">
              {bebidas.map(b => (
                <button key={b} className={`ep-ing bebida ${bebida === b ? 'activo' : ''}`} onClick={() => setBebida(b)}>🥤 {b}</button>
              ))}
            </div>
          </>
        )}

        {quitables.length > 0 && (
          <>
            <h3>{publico ? '¿Le quitamos algo?' : 'Trae · toca lo que NO quiere'}</h3>
            <div className="ep-ingredientes">
              {quitables.map(g => (
                <button key={g.id} className={`ep-ing ${sin.includes(g.id) ? 'sin' : ''}`} onClick={() => alterna(sin, setSin, g.id)}>
                  {sin.includes(g.id) ? <><X size={14} /> Sin {g.nombre.toLowerCase()}</> : g.nombre}
                </button>
              ))}
            </div>
          </>
        )}

        {(adiciones.length > 0 || generales.length > 0) && (
          <>
            <h3>Adiciones</h3>
            <div className="ep-ingredientes">
              {adiciones.map(g => (
                <button key={g.id} className={`ep-ing extra ${extras.includes(g.id) ? 'activo' : ''}`} onClick={() => alterna(extras, setExtras, g.id)}>
                  {extras.includes(g.id) ? '✓' : '+'} {g.nombre} <small>{pesos(g.precio)}</small>
                </button>
              ))}
              {generales.filter(g => !adiciones.some(a => a.nombre.toLowerCase() === g.nombre.toLowerCase())).map(g => (
                <button key={'g' + g.id} className={`ep-ing extra ${adics.includes(g.id) ? 'activo' : ''}`} onClick={() => alterna(adics, setAdics, g.id)}>
                  {adics.includes(g.id) ? '✓' : '+'} {g.nombre} <small>{pesos(g.precio)}</small>
                </button>
              ))}
            </div>
          </>
        )}

        {!publico && (
          <>
            <button className={`ep-llevar ${llevar ? 'activo' : ''}`} onClick={() => setLlevar(v => !v)}>
              🥡 {llevar ? 'Para llevar (empacar)' : 'Para comer aquí · tocar si es para llevar'}
            </button>
            {puestos > 0 && (verPuestos ? (
              <div className="chips">
                <span className="tenue pequeño">👤 Para:</span>
                <button className={`chip mini ${!puesto ? 'activo' : ''}`} onClick={() => setPuesto(null)}>La mesa</button>
                {Array.from({ length: Math.max(puestos, puesto || 0) }, (_, k) => k + 1).map(n => (
                  <button key={n} className={`chip mini ${puesto === n ? 'activo' : ''}`} onClick={() => setPuesto(n)}>Persona {n}</button>
                ))}
                <button className="chip mini" onClick={() => setPuesto(Math.max(puestos, puesto || 0) + 1)} aria-label="Otra persona"><Plus size={13} /></button>
              </div>
            ) : (
              <button className="ep-llevar" onClick={() => setVerPuestos(true)}>👤 ¿Para quién es? (opcional)</button>
            ))}
          </>
        )}

        <h3>Notas</h3>
        {!publico && (
          <div className="chips desplazable">
            {NOTAS_RAPIDAS.map(n => <button key={n} className="chip mini" onClick={() => notaRapida(n)}>{n}</button>)}
          </div>
        )}
        <input className="campo" placeholder={publico ? 'Algo más que debamos saber' : 'Ej: término medio, sin hielo…'} value={notas} maxLength={200}
          onChange={e => setNotas(e.target.value)} />

        <div className="ep-pie">
          <div className="contador grande">
            <button onClick={() => cambiarCantidad(Math.max(1, cantidad - 1))} aria-label="Menos"><Minus size={20} /></button>
            <span>{cantidad}</span>
            <button onClick={() => cambiarCantidad(Math.min(50, cantidad + 1))} aria-label="Más"><Plus size={20} /></button>
          </div>
          <button className="boton primario grande crece" disabled={!(linea.precio > 0 || enReparto) || !!falta || !!repartoFalta} onClick={agregar}>
            {repartoFalta || (falta ? `Elige ${falta.toLowerCase()}` : linea.precio > 0 || enReparto ? `${textoBoton} · ${pesos(total)}` : 'Falta ponerle precio')}
          </button>
        </div>
        {alCambiarPlato && <button className="boton grande" onClick={alCambiarPlato}>🔄 Cambiar por otro plato</button>}
        {alQuitar && <button className="boton peligro grande" onClick={alQuitar}>Quitar del pedido</button>}
      </div>
    </div>
  )
}
