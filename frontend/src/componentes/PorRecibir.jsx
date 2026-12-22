import { useState } from 'react'
import { X, HandCoins } from 'lucide-react'
import { useDatos, pedir } from '../servicios/api'
import { pesos, fechaHora } from '../utils/formato'
import { Vendido } from './DetalleCuenta'
import Transferencias from './Transferencias'

// Cierres que Sebastián o Laura ya hicieron y Yoni no ha confirmado. Al
// confirmar, se crean solos los movimientos de Finanzas.
export default function PorRecibir({ compacto = false }) {
  const { datos, recargar } = useDatos('/caja/turnos?estado=cerrado')
  const [abierto, setAbierto] = useState(null)
  if (!datos?.length) return null

  return (
    <>
      <section className="tarjeta por-recibir">
        <h3><HandCoins size={16} /> Cuentas por recibir</h3>
        {datos.map(t => {
          const dif = t.efectivo_contado - t.efectivo_esperado
          return (
            <button key={t.id} className="movimiento" onClick={() => setAbierto(t.id)}>
              <span className="punto" style={{ background: t.color }} />
              <div className="crece">
                <strong>{t.negocio} · {t.cerrado_por || ''}</strong>
                <small>{fechaHora(t.cerrado_en)}{Math.abs(dif) > 0.5 ? (dif > 0 ? ` · sobran ${pesos(dif)}` : ` · faltan ${pesos(-dif)}`) : ' · cuadra'}</small>
              </div>
              <strong>{pesos(t.efectivo_entregado)}</strong>
            </button>
          )
        })}
        {compacto && <small className="tenue">Toca uno para ver el detalle y confirmar.</small>}
      </section>
      {abierto && <DetalleTurno id={abierto} alCerrar={() => setAbierto(null)} alRecibir={() => { setAbierto(null); window.dispatchEvent(new Event('cola-enviada')); recargar() }} />}
    </>
  )
}

function DetalleTurno({ id, alCerrar, alRecibir }) {
  const { datos } = useDatos(`/caja/turnos/${id}`)
  const { datos: cuentas } = useDatos('/cuentas')
  const [enviando, setEnviando] = useState(false)
  const nombreCuenta = cid => cuentas?.find(c => c.id === cid)?.nombre || 'Transferencia'

  async function recibir() {
    setEnviando(true)
    try {
      await pedir('POST', `/caja/turnos/${id}/recibir`, {})
      alRecibir()
    } catch (e) {
      alert(e.message === 'Sin conexión' ? 'Necesitas señal para confirmar.' : e.message)
    } finally {
      setEnviando(false)
    }
  }

  const t = datos?.turno
  const r = datos?.resumen
  const dif = t ? t.efectivo_contado - t.efectivo_esperado : 0
  return (
    <div className="hoja-fondo" onClick={alCerrar}>
      <div className="hoja hoja-alta" onClick={e => e.stopPropagation()}>
        <div className="hoja-titulo">
          <h2>Cierre de caja</h2>
          <button className="icono" onClick={alCerrar} aria-label="Cerrar"><X size={20} /></button>
        </div>
        {!t ? <p className="tenue">Cargando…</p> : (
          <>
            <p className="tenue">{fechaHora(t.abierto_en)} → {fechaHora(t.cerrado_en)}</p>
            <div className="cuadre">
              <div><span>Base</span><span>{pesos(t.base_inicial)}</span></div>
              <div><span>Ventas en efectivo</span><span className="positivo">+{pesos(r.por_metodo.efectivo)}</span></div>
              {r.abonos?.efectivo > 0 && <div><span>Abonos de clientes</span><span className="positivo">+{pesos(r.abonos.efectivo)}</span></div>}
              <div><span>Gastos de caja</span><span className="negativo">−{pesos(r.gastos_total)}</span></div>
              <div className="total"><span>Debería haber</span><strong>{pesos(t.efectivo_esperado)}</strong></div>
              <div><span>Contaron</span><strong>{pesos(t.efectivo_contado)}</strong></div>
              <div className={Math.abs(dif) <= 0.5 ? 'positivo' : 'negativo'}>
                <span>Diferencia</span><strong>{Math.abs(dif) <= 0.5 ? 'Cuadra' : (dif > 0 ? '+' : '−') + pesos(Math.abs(dif))}</strong>
              </div>
            </div>
            {datos.gastos.length > 0 && (
              <>
                <h3>Gastos</h3>
                {datos.gastos.map(g => <div key={g.id} className="fila-negocio"><span className="crece">{g.descripcion}</span><span>{pesos(g.monto)}</span></div>)}
              </>
            )}
            <h3>Entra a tus cuentas</h3>
            <div className="cuadre">
              <div><span>Efectivo (te entregan)</span><strong>{pesos(t.efectivo_entregado)}</strong></div>
              {r.transferencias_por_cuenta.map(x => (
                <div key={x.cuenta_dinero_id}><span>{nombreCuenta(x.cuenta_dinero_id)}</span><span>{pesos(x.total)}</span></div>
              ))}
              {r.por_metodo.tarjeta > 0 && <div><span>Bold</span><span>{pesos(r.por_metodo.tarjeta)}</span></div>}
              {r.abonos?.total - r.abonos?.efectivo > 0 && <div><span>Abonos por transferencia o tarjeta</span><span>{pesos(r.abonos.total - r.abonos.efectivo)}</span></div>}
              {r.por_metodo.fiado > 0 && <div className="tenue"><span>📒 Fiado (no entró plata)</span><span>{pesos(r.por_metodo.fiado)}</span></div>}
              <div className="total"><span>Total vendido</span><strong>{pesos(r.ventas_total)}</strong></div>
            </div>
            {r.abonos?.lista.length > 0 && (
              <>
                <h3>Abonos de clientes · {pesos(r.abonos.total)}</h3>
                {r.abonos.lista.map((a, i) => <div key={i} className="fila-negocio"><span className="crece">{a.cliente} <small className="tenue">{a.metodo}</small></span><span>{pesos(a.monto)}</span></div>)}
              </>
            )}
            {r.cuentas_pagadas > 0 && (
              <details className="descuento">
                <summary>Ver cada cuenta con sus platos</summary>
                <Vendido negocioId={t.negocio_id} turnoId={t.id} />
              </details>
            )}
            {(r.por_metodo.transferencia > 0 || r.abonos?.transferencia > 0 || r.propinas.transferencias.length > 0) && (
              <details className="descuento">
                <summary>Ver transferencias y comprobantes</summary>
                <Transferencias negocioId={t.negocio_id} turnoId={t.id} />
              </details>
            )}
            {t.notas_cierre && <p className="nota">“{t.notas_cierre}”</p>}
            <button className="boton exito grande" onClick={recibir} disabled={enviando}>
              {enviando ? 'Guardando…' : `Recibí ${pesos(t.efectivo_entregado)}`}
            </button>
            <p className="tenue centrado">Al confirmar se registran las ventas, los gastos y el descuadre en Finanzas.</p>
          </>
        )}
      </div>
    </div>
  )
}
