// Hojas (formularios inferiores) de proveedores, insumos y pedidos.
// Requieren señal: son configuración o pagos que tocan dinero.
import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { useDatos, pedir } from '../servicios/api'
import { pesos, aNumero, conPuntos, aDecimal, cantidad } from '../utils/formato'

const avisar = e => alert(e.message === 'Sin conexión' ? 'Necesitas señal para guardar esto.' : e.message)

export function Hoja({ titulo, alCerrar, children }) {
  return (
    <div className="hoja-fondo" onClick={alCerrar}>
      <div className="hoja hoja-alta" onClick={e => e.stopPropagation()}>
        <div className="hoja-titulo">
          <h2>{titulo}</h2>
          <button className="icono" onClick={alCerrar} aria-label="Cerrar"><X size={20} /></button>
        </div>
        {children}
      </div>
    </div>
  )
}

export const Campo = ({ etiqueta, children, ayuda }) => (
  <label className="campo-etiquetado">
    <span>{etiqueta}</span>
    {children}
    {ayuda && <small className="tenue">{ayuda}</small>}
  </label>
)

// ---------- proveedor ----------
export function EditarProveedor({ proveedor, negocioId, alCerrar, alGuardar }) {
  const [f, setF] = useState({
    nombre: proveedor.nombre || '', contacto: proveedor.contacto || '', telefono: proveedor.telefono || '',
    modo_pedido: proveedor.modo_pedido || 'ciclo', cada_dias: proveedor.cada_dias ?? 8, dias_entrega: proveedor.dias_entrega ?? 1,
    dias_credito: proveedor.dias_credito ?? 0, notas: proveedor.notas || '',
  })
  const set = k => e => setF(x => ({ ...x, [k]: e.target.value }))

  async function guardar() {
    if (!f.nombre.trim()) return alert('Escribe el nombre')
    try {
      if (proveedor.nuevo) await pedir('POST', '/proveedores', { ...f, negocio_id: negocioId })
      else await pedir('PUT', `/proveedores/${proveedor.id}`, f)
      alGuardar()
    } catch (e) { avisar(e) }
  }
  async function quitar() {
    if (!confirm(`¿Quitar a ${proveedor.nombre}? Sus pedidos anteriores se conservan.`)) return
    await pedir('PUT', `/proveedores/${proveedor.id}`, { activo: false }).then(alGuardar).catch(avisar)
  }

  return (
    <Hoja titulo={proveedor.nuevo ? 'Nuevo proveedor' : proveedor.nombre} alCerrar={alCerrar}>
      <Campo etiqueta="Nombre"><input className="campo" value={f.nombre} onChange={set('nombre')} placeholder="Ej. Carnes Don Pedro" /></Campo>
      <div className="fila">
        <Campo etiqueta="Contacto"><input className="campo" value={f.contacto} onChange={set('contacto')} placeholder="Opcional" /></Campo>
        <Campo etiqueta="WhatsApp / teléfono"><input className="campo" inputMode="tel" value={f.telefono} onChange={set('telefono')} placeholder="300 123 4567" /></Campo>
      </div>
      <h3>¿Cada cuánto se le pide?</h3>
      <div className="chips">
        <button className={`chip ${f.modo_pedido === 'ciclo' ? 'activo' : ''}`} onClick={() => setF(x => ({ ...x, modo_pedido: 'ciclo' }))}>Cada tantos días</button>
        <button className={`chip ${f.modo_pedido === 'cuando_se_acabe' ? 'activo' : ''}`} onClick={() => setF(x => ({ ...x, modo_pedido: 'cuando_se_acabe' }))}>Cuando se acabe</button>
      </div>
      <div className="fila">
        {f.modo_pedido === 'ciclo' && (
          <Campo etiqueta="Cada (días)"><input className="campo" inputMode="numeric" value={f.cada_dias} onChange={set('cada_dias')} /></Campo>
        )}
        <Campo etiqueta="Tarda en llegar (días)"><input className="campo" inputMode="numeric" value={f.dias_entrega} onChange={set('dias_entrega')} /></Campo>
      </div>
      <h3>¿Cómo se le paga?</h3>
      <div className="chips">
        <button className={`chip ${Number(f.dias_credito) === 0 ? 'activo' : ''}`} onClick={() => setF(x => ({ ...x, dias_credito: 0 }))}>Contra entrega</button>
        <button className={`chip ${Number(f.dias_credito) > 0 ? 'activo' : ''}`} onClick={() => setF(x => ({ ...x, dias_credito: Number(x.dias_credito) || 8 }))}>A crédito</button>
      </div>
      {Number(f.dias_credito) > 0 && (
        <Campo etiqueta="Días de crédito"><input className="campo" inputMode="numeric" value={f.dias_credito} onChange={set('dias_credito')} /></Campo>
      )}
      <Campo etiqueta="Notas"><input className="campo" value={f.notas} onChange={set('notas')} placeholder="Ej. pedir antes de las 10 a. m." /></Campo>
      <button className="boton primario grande" onClick={guardar}>Guardar</button>
      {!proveedor.nuevo && <button className="boton peligro grande" onClick={quitar}>Quitar proveedor</button>}
    </Hoja>
  )
}

// ---------- insumo ----------
const UNIDADES = ['und', 'kg', 'g', 'lb', 'l', 'ml']
const EMPAQUES = ['und', 'kg', 'caja', 'paca', 'bulto', 'canasta', 'bolsa', 'galón', 'docena']

export function EditarInsumo({ insumo, negocioId, proveedores, alCerrar, alGuardar }) {
  const [f, setF] = useState({
    nombre: insumo.nombre || '', categoria: insumo.categoria || '', proveedor_id: insumo.proveedor_id || null,
    unidad_base: insumo.unidad_base || 'und', unidad_compra: insumo.unidad_compra || 'und',
    factor_compra: insumo.factor_compra ?? 1, stock_minimo: insumo.stock_minimo ?? 0, precio_compra: insumo.precio_compra || 0,
  })
  const set = k => e => setF(x => ({ ...x, [k]: e.target.value }))
  const mismaUnidad = f.unidad_compra === f.unidad_base
  useEffect(() => { if (mismaUnidad) setF(x => ({ ...x, factor_compra: 1 })) }, [mismaUnidad])

  async function guardar() {
    if (!f.nombre.trim()) return alert('Escribe el nombre')
    const cuerpo = { ...f, factor_compra: aDecimal(f.factor_compra) || 1, stock_minimo: aDecimal(f.stock_minimo) || 0 }
    try {
      if (insumo.nuevo) await pedir('POST', '/insumos', { ...cuerpo, negocio_id: negocioId })
      else await pedir('PUT', `/insumos/${insumo.id}`, cuerpo)
      alGuardar()
    } catch (e) { avisar(e) }
  }
  async function quitar() {
    if (!confirm(`¿Quitar ${insumo.nombre} del inventario?`)) return
    await pedir('PUT', `/insumos/${insumo.id}`, { activo: false }).then(alGuardar).catch(avisar)
  }

  return (
    <Hoja titulo={insumo.nuevo ? 'Nuevo insumo' : insumo.nombre} alCerrar={alCerrar}>
      <Campo etiqueta="Nombre"><input className="campo" value={f.nombre} onChange={set('nombre')} placeholder="Ej. Carne de res, Papa, Gaseosa" /></Campo>
      <h3>Proveedor</h3>
      <div className="chips">
        {proveedores.map(p => (
          <button key={p.id} className={`chip ${f.proveedor_id === p.id ? 'activo' : ''}`} onClick={() => setF(x => ({ ...x, proveedor_id: p.id }))}>{p.nombre}</button>
        ))}
        {!proveedores.length && <small className="tenue">Primero crea el proveedor en la pestaña Proveedores.</small>}
      </div>
      <h3>Se cuenta en</h3>
      <div className="chips">
        {UNIDADES.map(u => <button key={u} className={`chip ${f.unidad_base === u ? 'activo' : ''}`} onClick={() => setF(x => ({ ...x, unidad_base: u }))}>{u}</button>)}
      </div>
      <h3>Se compra por</h3>
      <div className="chips">
        {EMPAQUES.map(u => <button key={u} className={`chip ${f.unidad_compra === u ? 'activo' : ''}`} onClick={() => setF(x => ({ ...x, unidad_compra: u }))}>{u}</button>)}
      </div>
      {!mismaUnidad && (
        <Campo etiqueta={`¿Cuántos ${f.unidad_base} trae 1 ${f.unidad_compra}?`} ayuda={`Ej. 1 paca = 24 und, 1 bulto = 50 kg`}>
          <input className="campo" inputMode="decimal" value={f.factor_compra} onChange={set('factor_compra')} />
        </Campo>
      )}
      <div className="fila">
        <Campo etiqueta={`Mínimo (${f.unidad_base})`} ayuda="Avisa cuando baje de aquí">
          <input className="campo" inputMode="decimal" value={f.stock_minimo} onChange={set('stock_minimo')} />
        </Campo>
        <Campo etiqueta={`Precio por ${f.unidad_compra}`}>
          <input className="campo" inputMode="numeric" value={f.precio_compra ? '$ ' + conPuntos(f.precio_compra) : ''}
            onChange={e => setF(x => ({ ...x, precio_compra: aNumero(e.target.value) }))} placeholder="$ 0" />
        </Campo>
      </div>
      <Campo etiqueta="Categoría (opcional)"><input className="campo" value={f.categoria} onChange={set('categoria')} placeholder="Ej. Carnes, Verduras, Bebidas" /></Campo>
      <button className="boton primario grande" onClick={guardar}>Guardar</button>
      {!insumo.nuevo && <button className="boton peligro grande" onClick={quitar}>Quitar insumo</button>}
    </Hoja>
  )
}

// ---------- forma de pago de un pedido ----------
export function ElegirPago({ esAdmin, valor, onChange, negocioId, sinDespues = false }) {
  const { datos: cuentas } = useDatos('/cuentas')
  const opciones = [
    ...(sinDespues ? [] : [{ k: 'despues', txt: 'Después' }]),
    { k: 'caja', txt: 'Con plata de la caja' },
    ...(esAdmin ? (cuentas || []).filter(c => c.tipo !== 'datafono').map(c => ({ k: 'cuenta:' + c.id, txt: c.nombre, color: c.color, neg: c.negocio_id })) : []),
  ]
  return (
    <div className="chips">
      {opciones.map(o => (
        <button key={o.k} className={`chip ${o.color ? 'cuenta' : ''} ${valor === o.k ? 'activo' : ''}`} style={o.color ? { '--color': o.color } : undefined}
          onClick={() => onChange(o.k)}>
          {o.txt}{o.neg && o.neg !== negocioId ? ' (otro negocio)' : ''}
        </button>
      ))}
    </div>
  )
}
export const aPago = v => (v === 'caja' ? { desde_caja: true } : v?.startsWith('cuenta:') ? { cuenta_id: Number(v.slice(7)) } : null)

export function RecibirPedido({ id, negocioId, esAdmin, alCerrar, alGuardar }) {
  const { datos: pedido } = useDatos(`/pedidos/${id}`)
  const [items, setItems] = useState(null)
  const [pago, setPago] = useState('despues')
  const [enviando, setEnviando] = useState(false)

  useEffect(() => {
    if (pedido && !items) {
      setItems(pedido.items.map(i => ({ id: i.id, cantidad_recibida: i.cantidad_compra, precio_unitario: i.precio_unitario })))
      setPago(pedido.dias_credito > 0 ? 'despues' : 'caja')
    }
  }, [pedido, items])

  if (!pedido || !items) return <Hoja titulo="Recibir pedido" alCerrar={alCerrar}><p className="tenue">Cargando…</p></Hoja>
  const total = items.reduce((a, i) => a + (aDecimal(i.cantidad_recibida) || 0) * (Number(i.precio_unitario) || 0), 0)
  const cambiar = (idx, k, v) => setItems(xs => xs.map((x, i) => (i === idx ? { ...x, [k]: v } : x)))

  async function recibir() {
    setEnviando(true)
    try {
      await pedir('POST', `/pedidos/${id}/recibir`, {
        items: items.map(i => ({ ...i, cantidad_recibida: aDecimal(i.cantidad_recibida) || 0 })),
        pagar: aPago(pago),
      })
      alGuardar()
    } catch (e) { avisar(e) } finally { setEnviando(false) }
  }

  return (
    <Hoja titulo={`Llegó: ${pedido.proveedor}`} alCerrar={alCerrar}>
      <p className="tenue">Revisa que llegue lo pedido y el precio de la factura. Cambia lo que no coincida.</p>
      {pedido.items.map((it, idx) => (
        <div key={it.id} className="recibir-item">
          <div className="crece">
            <strong>{it.nombre}</strong>
            <small className="tenue">Pedido: {cantidad(it.cantidad_compra)} {it.unidad_compra}</small>
          </div>
          <input inputMode="decimal" value={items[idx].cantidad_recibida} aria-label="Cantidad recibida"
            onChange={e => cambiar(idx, 'cantidad_recibida', e.target.value)} />
          <span className="tenue">{it.unidad_compra}</span>
          <input inputMode="numeric" className="precio" value={'$' + conPuntos(items[idx].precio_unitario)} aria-label="Precio"
            onChange={e => cambiar(idx, 'precio_unitario', aNumero(e.target.value))} />
        </div>
      ))}
      <div className="total-cobro"><small>Total factura</small><strong>{pesos(total)}</strong></div>
      <h3>¿Se paga ahora?</h3>
      <ElegirPago esAdmin={esAdmin} valor={pago} onChange={setPago} negocioId={negocioId} />
      {pago === 'despues' && <small className="tenue">{pedido.dias_credito > 0 ? `Queda por pagar a ${pedido.dias_credito} días.` : 'Queda en "por pagar".'}</small>}
      {pago === 'caja' && <small className="tenue">Queda como gasto de la caja de hoy (la caja debe estar abierta).</small>}
      <button className="boton primario grande" onClick={recibir} disabled={enviando}>{enviando ? 'Guardando…' : 'Recibido'}</button>
    </Hoja>
  )
}

export function PagarPedido({ pedido, negocioId, esAdmin, alCerrar, alGuardar }) {
  const [pago, setPago] = useState(null)
  const [enviando, setEnviando] = useState(false)
  async function pagar() {
    if (!aPago(pago)) return alert('Elige con qué se paga')
    setEnviando(true)
    try {
      await pedir('POST', `/pedidos/${pedido.id}/pagar`, aPago(pago))
      alGuardar()
    } catch (e) { avisar(e) } finally { setEnviando(false) }
  }
  return (
    <Hoja titulo={`Pagar a ${pedido.proveedor}`} alCerrar={alCerrar}>
      <div className="total-cobro"><small>Total</small><strong>{pesos(pedido.total)}</strong></div>
      <h3>¿Con qué se paga?</h3>
      <ElegirPago esAdmin={esAdmin} valor={pago} onChange={setPago} negocioId={negocioId} sinDespues />
      <button className="boton exito grande" onClick={pagar} disabled={enviando || !aPago(pago)}>{enviando ? 'Pagando…' : `Pagar ${pesos(pedido.total)}`}</button>
      <p className="tenue centrado">Queda registrado en Finanzas como gasto de proveedores.</p>
    </Hoja>
  )
}
