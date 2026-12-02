import { useEffect, useState } from 'react'
import { Routes, Route, Navigate, NavLink } from 'react-router-dom'
import { Home, Wallet, Store, Users, LayoutGrid } from 'lucide-react'
import { sesion, precargar, sincronizar } from './servicios/api'
import Login from './pantallas/Login'
import Inicio from './pantallas/Inicio'
import Finanzas from './pantallas/Finanzas'
import Proximamente from './pantallas/Proximamente'
import Mas from './pantallas/Mas'

// Lo que se descarga al entrar para poder trabajar sin señal.
const ESENCIALES_ADMIN = ['/negocios', '/cuentas', '/categorias']

export default function App() {
  const [usuario, setUsuario] = useState(sesion.usuario())

  useEffect(() => {
    const alCerrar = () => setUsuario(null)
    window.addEventListener('sesion-cerrada', alCerrar)
    return () => window.removeEventListener('sesion-cerrada', alCerrar)
  }, [])

  useEffect(() => {
    if (!usuario) return
    precargar(usuario.rol === 'admin' ? ESENCIALES_ADMIN : ['/negocios'])
    sincronizar()
  }, [usuario])

  if (!usuario) return <Login alEntrar={setUsuario} />

  return (
    <div className="app">
      <main className="contenido">
        <Routes>
          <Route path="/" element={<Inicio usuario={usuario} />} />
          <Route path="/finanzas" element={<Finanzas />} />
          <Route path="/caja" element={<Proximamente titulo="Caja del día" fase={2}
            texto="Apertura con base, ventas por mesa, gastos de caja y cierre con entrega de cuentas de Sebastián y Laura." />} />
          <Route path="/personal" element={<Proximamente titulo="Personal" fase={4}
            texto="Cronograma semanal y mensual con turnos que se arrastran, empleados de cada negocio y fechas de pago." />} />
          <Route path="/mas" element={<Mas usuario={usuario} />} />
          <Route path="/proveedores" element={<Proximamente titulo="Proveedores e inventario" fase={3}
            texto="Conteo cada 8 días, unidades, kilos o cajas, y cantidades sugeridas según el último pedido y el consumo." />} />
          <Route path="/menu" element={<Proximamente titulo="Menú y mesas" fase={2}
            texto="Menú de cada negocio, mesas con su QR y cuentas abiertas por mesa." />} />
          <Route path="/reservas" element={<Proximamente titulo="Eventos y reservas" fase={5}
            texto="Eventos especiales de la discoteca y reserva de mesas con anticipo." />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <nav className="barra-nav">
        <NavLink to="/" end><Home size={22} /><span>Inicio</span></NavLink>
        <NavLink to="/caja"><Store size={22} /><span>Caja</span></NavLink>
        {usuario.rol === 'admin' && <NavLink to="/finanzas"><Wallet size={22} /><span>Finanzas</span></NavLink>}
        {usuario.rol === 'admin' && <NavLink to="/personal"><Users size={22} /><span>Personal</span></NavLink>}
        <NavLink to="/mas"><LayoutGrid size={22} /><span>Más</span></NavLink>
      </nav>
    </div>
  )
}
