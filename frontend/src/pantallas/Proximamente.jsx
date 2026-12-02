import { Hammer } from 'lucide-react'
import Cabecera from '../componentes/Cabecera'

export default function Proximamente({ titulo, texto, fase }) {
  return (
    <>
      <Cabecera titulo={titulo} />
      <div className="vacio">
        <Hammer size={40} />
        <h2>En construcción</h2>
        <p>{texto}</p>
        <span className="chip">Fase {fase} del plan</span>
      </div>
    </>
  )
}
