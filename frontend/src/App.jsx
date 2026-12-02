import { useEffect, useState } from 'react'
import { Routes, Route, Navigate, NavLink, useNavigate } from 'react-router-dom'
import { Home, Wallet, Store, Users, LayoutGrid } from 'lucide-react'
import { sesion, precargar, sincronizar } from './servicios/api'
import { rutasEsenciales } from './servicios/caja'
import Login from './pantallas/Login'
import Inicio from './pantallas/Inicio'
import Finanzas from './pantallas/Finanzas'
import Caja from './pantallas/Caja'
import Cuenta from './pantallas/Cuenta'
import MenuMesas from './pantallas/MenuMesas'
import Usuarios from './pantallas/Usuarios'
import Proximamente from './pantallas/Proximamente'
import Mas from './pantallas/Mas'

// Lo que se descarga al entrar para poder trabajar sin señal.
function esenciales(usuario) {
  const base = ['/negocios', '/cuentas', '/categorias']
  if (usuario.rol === 'admin') return [...base, '/caja/turnos?estado=cerrado']
  return [...base, ...rutasEsenciales(usuario.negocio_id)]
}

export default function App() {
  const [usuario, setUsuario] = useState(sesion.usuario())
  const navegar = useNavigate()

  useEffect(() => {
    // Al salir se vuelve al inicio: quien entre después arranca en su pantalla.
    const alCerrar = () => { setUsuario(null); navegar('/', { replace: true }) }
    window.addEventListener('sesion-cerrada', alCerrar)
    return () => window.removeEventListener('sesion-cerrada', alCerrar)
  }, [])

  useEffect(() => {
    if (!usuario) return
    precargar(esenciales(usuario))
    sincronizar()
  }, [usuario])

  if (!usuario) return <Login alEntrar={setUsuario} />
  const esAdmin = usuario.rol === 'admin'

  return (
    <div className="app">
      <main className="contenido">
        <Routes>
          {/* El encargado entra directo a su caja */}
          <Route path="/" element={esAdmin ? <Inicio usuario={usuario} /> : <Caja usuario={usuario} />} />
          <Route path="/caja" element={<Caja usuario={usuario} />} />
          <Route path="/caja/cuenta/:ref" element={<Cuenta />} />
          {esAdmin && <Route path="/finanzas" element={<Finanzas />} />}
          {esAdmin && <Route path="/menu" element={<MenuMesas />} />}
          {esAdmin && <Route path="/usuarios" element={<Usuarios />} />}
          {esAdmin && <Route path="/personal" element={<Proximamente titulo="Personal" fase={4}
            texto="Cronograma semanal y mensual con turnos que se arrastran, horarios fijos, y fechas de pago por turno o quincena." />} />}
          <Route path="/mas" element={<Mas usuario={usuario} />} />
          <Route path="/proveedores" element={<Proximamente titulo="Proveedores e inventario" fase={3}
            texto="Conteo cada 8 días, unidades, kilos o cajas, y cantidades sugeridas según el último pedido y el consumo." />} />
          <Route path="/reservas" element={<Proximamente titulo="Eventos y reservas" fase={5}
            texto="Eventos de La Estación con cover opcional y reserva de mesas por zona con consumo mínimo." />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <nav className="barra-nav">
        {esAdmin && <NavLink to="/" end><Home size={22} /><span>Inicio</span></NavLink>}
        <NavLink to={esAdmin ? '/caja' : '/'} end={!esAdmin}><Store size={22} /><span>Caja</span></NavLink>
        {esAdmin && <NavLink to="/finanzas"><Wallet size={22} /><span>Finanzas</span></NavLink>}
        {esAdmin && <NavLink to="/personal"><Users size={22} /><span>Personal</span></NavLink>}
        <NavLink to="/mas"><LayoutGrid size={22} /><span>Más</span></NavLink>
      </nav>
    </div>
  )
}
