import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Check, Search } from 'lucide-react'
import Cabecera from '../componentes/Cabecera'
import { useDatos, escribir } from '../servicios/api'
import { negocioCaja } from '../servicios/caja'
import { aDecimal, cantidad } from '../utils/formato'

// Conteo de inventario (cada 8 días). Funciona sin señal y guarda el
// avance en el celular por si se cierra la app a mitad del conteo.
// Lo que viene en empaque (paca, caja, bulto) se puede contar en empaques
// completos + sueltos.
export default function Conteo() {
  const navegar = useNavigate()
  const { datos: negocios } = useDatos('/negocios')
  const negocioId = negocioCaja() || negocios?.[0]?.id
  const { datos: insumos } = useDatos(negocioId ? `/insumos?negocio_id=${negocioId}` : null)
  const { datos: proveedores } = useDatos(negocioId ? `/proveedores?negocio_id=${negocioId}` : null)
  const claveBorrador = `conteo_borrador_${negocioId}`
  const [valores, setValores] = useState(() => {
    try { return JSON.parse(localStorage.getItem(claveBorrador)) || {} } catch { return {} }
  })
  const [buscar, setBuscar] = useState('')
  const [enviando, setEnviando] = useState(false)

  useEffect(() => {
    try { localStorage.setItem(claveBorrador, JSON.stringify(valores)) } catch {}
  }, [valores, claveBorrador])

  const totalDe = i => {
    const v = valores[i.id] || {}
    const empaques = aDecimal(v.empaques)
    const sueltos = aDecimal(v.sueltos)
    if (empaques === null && sueltos === null) return null
    return (empaques || 0) * (i.factor_compra || 1) + (sueltos || 0)
  }

  const grupos = useMemo(() => {
    if (!insumos) return []
    const q = buscar.trim().toLowerCase()
    const lista = insumos.filter(i => !q || i.nombre.toLowerCase().includes(q))
    return [
      ...(proveedores || []).map(p => ({ titulo: p.nombre, items: lista.filter(i => i.proveedor_id === p.id) })),
      { titulo: 'Otros', items: lista.filter(i => !(proveedores || []).some(p => p.id === i.proveedor_id)) },
    ].filter(g => g.items.length)
  }, [insumos, proveedores, buscar])

  if (!insumos) return <><Cabecera titulo="Conteo" alVolver={() => navegar(-1)} /><p className="tenue">Cargando…</p></>
  const contados = insumos.filter(i => totalDe(i) !== null)
  const set = (id, k) => e => setValores(v => ({ ...v, [id]: { ...v[id], [k]: e.target.value } }))

  async function guardar() {
    if (!contados.length) return alert('Escribe al menos una cantidad')
    const faltan = insumos.length - contados.length
    if (faltan > 0 && !confirm(`Faltan ${faltan} insumo(s) por contar. Esos se quedan con el conteo anterior. ¿Guardar así?`)) return
    setEnviando(true)
    try {
      const r = await escribir('/conteos', {
        negocio_id: negocioId, fecha: new Date().toISOString(),
        items: contados.map(i => ({ insumo_id: i.id, cantidad: totalDe(i) })),
      }, { descripcion: `Conteo de inventario (${contados.length} insumos)` })
      localStorage.removeItem(claveBorrador)
      if (r.pendiente) alert('Conteo guardado en el celular. Se envía solo cuando vuelva la señal.')
      navegar('/proveedores?ver=inventario', { replace: true })
    } catch (e) {
      alert(e.message)
    } finally {
      setEnviando(false)
    }
  }

  return (
    <>
      <Cabecera titulo="Conteo de inventario" ayuda="conteo" alVolver={() => navegar(-1)} />
      <p className="tenue">Cuenta lo que hay ahora. Lo que vaya en empaque cerrado se puede anotar por empaques y sueltos.</p>
      <div className="buscador">
        <Search size={16} />
        <input placeholder="Buscar insumo" value={buscar} onChange={e => setBuscar(e.target.value)} />
      </div>

      {grupos.map(g => (
        <section key={g.titulo} className="tarjeta">
          <h3>{g.titulo}</h3>
          {g.items.map(i => {
            const v = valores[i.id] || {}
            const t = totalDe(i)
            const conEmpaque = i.unidad_compra !== i.unidad_base && i.factor_compra > 1
            return (
              <div key={i.id} className={`conteo-item ${t !== null ? 'hecho' : ''}`}>
                <div className="crece">
                  <strong>{t !== null && <Check size={14} className="positivo" />} {i.nombre}</strong>
                  <small className="tenue">
                    {i.stock_contado !== null ? `Antes: ${cantidad(i.stock_contado)} ${i.unidad_base}` : 'Primer conteo'}
                    {t !== null && conEmpaque ? ` · total ${cantidad(t)} ${i.unidad_base}` : ''}
                  </small>
                </div>
                {conEmpaque && (
                  <label className="conteo-campo">
                    <input inputMode="decimal" placeholder="0" value={v.empaques ?? ''} onChange={set(i.id, 'empaques')} />
                    <span>{i.unidad_compra}</span>
                  </label>
                )}
                <label className="conteo-campo">
                  <input inputMode="decimal" placeholder="0" value={v.sueltos ?? ''} onChange={set(i.id, 'sueltos')} />
                  <span>{i.unidad_base}</span>
                </label>
              </div>
            )
          })}
        </section>
      ))}

      <div className="barra-cobro">
        <div><small>Contados</small><strong>{contados.length} / {insumos.length}</strong></div>
        <button className="boton primario" onClick={guardar} disabled={enviando || !contados.length}><Check size={18} /> Guardar conteo</button>
      </div>
      <div style={{ height: 90 }} />
    </>
  )
}
