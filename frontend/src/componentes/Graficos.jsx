// Gráficos propios (SVG, sin librerías): columnas por fecha y barras acostadas.
import { useEffect, useRef, useState } from 'react'
import { pesos, pesosCorto } from '../utils/formato'

function useAncho() {
  const ref = useRef(null)
  const [ancho, setAncho] = useState(320)
  useEffect(() => {
    const medir = () => ref.current && setAncho(ref.current.clientWidth || 320)
    medir()
    const o = new ResizeObserver(medir)
    o.observe(ref.current)
    return () => o.disconnect()
  }, [])
  return [ref, ancho]
}

// Marcas redondas para el eje: 0, 500 mil, 1 M…
function marcas(min, max) {
  const tramo = (max - min) / 3 || 1
  const base = 10 ** Math.floor(Math.log10(tramo))
  const paso = [1, 2, 2.5, 5, 10].map(k => k * base).find(p => p >= tramo)
  const l = []
  for (let v = Math.floor(min / paso) * paso; v < max + paso * 0.999; v += paso) l.push(v)
  return l
}

// Columna con las puntas redondas solo del lado del dato.
const columna = (x, y, w, h, abajo) => {
  const r = Math.min(4, w / 2, h)
  return abajo
    ? `M${x},${y}h${w}v${h - r}q0,${r} ${-r},${r}h${-(w - 2 * r)}q${-r},0 ${-r},${-r}z`
    : `M${x},${y + h}v${-(h - r)}q0,${-r} ${r},${-r}h${w - 2 * r}q${r},0 ${r},${r}v${h - r}z`
}

// grupos: [{ clave, titulo, corto, valores: [uno por serie] }] · series: [{ nombre, color }]
// apiladas: una encima de otra (suman); si no, una al lado de otra (pueden ser negativas).
// Al tocar una columna se ve su valor arriba.
export function Columnas({ grupos, series, apiladas = false, formato = pesos, eje = pesosCorto, nombre }) {
  const [ref, ancho] = useAncho()
  const [elegida, setElegida] = useState(null)
  const total = g => g.valores.reduce((a, v) => a + v, 0)
  const sel = grupos.find(g => g.clave === elegida) || [...grupos].reverse().find(g => g.valores.some(Boolean)) || grupos[grupos.length - 1]
  const todos = grupos.flatMap(g => (apiladas ? [total(g)] : g.valores))
  const ticks = marcas(Math.min(0, ...todos), Math.max(0, ...todos) || 1)
  const [min, max] = [ticks[0], ticks[ticks.length - 1]]
  const M = { izq: 46, der: 2, arr: 8, abj: 20 }, alto = 170
  const W = ancho - M.izq - M.der, H = alto - M.arr - M.abj
  const y = v => M.arr + H - ((v - min) / (max - min)) * H
  const paso = W / grupos.length
  const grosor = Math.min(26, Math.max(2, paso * 0.72))
  const cada = Math.ceil(grupos.length / Math.max(1, Math.floor(W / 40)))

  return (
    <div className="grafico">
      <div className="grafico-dato" aria-live="polite">
        <span>{sel.titulo}</span>
        <strong>{formato(total(sel))}</strong>
      </div>
      {series.length > 1 && (
        <div className="grafico-leyenda">
          {series.map((s, i) => <span key={s.nombre}><i style={{ background: s.color }} />{s.nombre} <b>{formato(sel.valores[i])}</b></span>)}
        </div>
      )}
      <div ref={ref}>
        <svg width={ancho} height={alto} role="img" aria-label={nombre}>
          {ticks.map(t => (
            <g key={t}>
              <line x1={M.izq} x2={ancho - M.der} y1={y(t)} y2={y(t)} className={t === 0 ? 'eje-cero' : 'eje-guia'} />
              <text x={M.izq - 6} y={y(t) + 4} textAnchor="end">{t === 0 ? '0' : eje(t)}</text>
            </g>
          ))}
          {grupos.map((g, k) => {
            const cx = M.izq + paso * (k + 0.5)
            let base = 0
            const w = apiladas ? grosor : Math.max(2, (grosor - 2 * (series.length - 1)) / series.length)
            return (
              <g key={g.clave} className={g === sel ? 'elegida' : ''} onClick={() => setElegida(g.clave)}>
                <rect x={M.izq + paso * k} y={M.arr} width={paso} height={H} className="grafico-toque" />
                {g.valores.map((v, i) => {
                  if (!v) return null
                  if (apiladas) {
                    const de = y(base), a = y(base + v); base += v
                    const ultima = !g.valores.slice(i + 1).some(Boolean)
                    const h = Math.max(1, de - a - (ultima ? 0 : 2))
                    return ultima ? <path key={i} d={columna(cx - w / 2, a, w, h)} fill={series[i].color} /> : <rect key={i} x={cx - w / 2} y={de - h} width={w} height={h} fill={series[i].color} />
                  }
                  const x = cx - grosor / 2 + i * (w + 2)
                  return <path key={i} d={columna(x, v > 0 ? y(v) : y(0), w, Math.max(1, Math.abs(y(v) - y(0))), v < 0)} fill={series[i].color} />
                })}
                {(grupos.length - 1 - k) % cada === 0 && <text x={cx} y={alto - 5} textAnchor="middle">{g.corto}</text>}
              </g>
            )
          })}
        </svg>
      </div>
      <details className="grafico-tabla">
        <summary>Ver los números</summary>
        <table>
          <thead><tr><th />{series.map(s => <th key={s.nombre}>{s.nombre}</th>)}</tr></thead>
          <tbody>{grupos.map(g => <tr key={g.clave}><td>{g.titulo}</td>{g.valores.map((v, i) => <td key={i}>{formato(v)}</td>)}</tr>)}</tbody>
        </table>
      </details>
    </div>
  )
}

// Barras acostadas: [{ clave, nombre, valor, texto, nota, color }]
export function BarrasLista({ filas, color = 'var(--primario-oscuro)', puestos = false }) {
  const max = Math.max(...filas.map(f => f.valor), 1)
  return filas.map((f, i) => (
    <div key={f.clave ?? f.nombre} className="barra-fila">
      <div className="barra-texto">
        <span>{puestos && <b className="puesto">{i + 1}</b>}{f.nombre}{f.nota && <small className="tenue"> · {f.nota}</small>}</span>
        <strong>{f.texto}</strong>
      </div>
      <div className="barra"><div className="barra-lleno" style={{ width: `${Math.max(1, (f.valor / max) * 100)}%`, background: f.color || color }} /></div>
    </div>
  ))
}
