import { useEffect, useState, lazy, Suspense } from 'react'
import { Routes, Route, Navigate, NavLink, useNavigate, useLocation } from 'react-router-dom'
import { Home, Wallet, Store, ChartColumn, LayoutGrid, Truck, BellRing, ListChecks } from 'lucide-react'
import { sesion, precargar, sincronizar } from './servicios/api'
import { rutasEsenciales } from './servicios/caja'
import './servicios/menuDia'
import Login from './pantallas/Login'
import Inicio from './pantallas/Inicio'
import Finanzas from './pantallas/Finanzas'
import Estadisticas from './pantallas/Estadisticas'
import Caja from './pantallas/Caja'
import Cuenta from './pantallas/Cuenta'
import MenuMesas from './pantallas/MenuMesas'
import Usuarios from './pantallas/Usuarios'
import Mas from './pantallas/Mas'
import Inventario from './pantallas/Inventario'
import PedidoNuevo from './pantallas/PedidoNuevo'
import Conteo from './pantallas/Conteo'
import Personal from './pantallas/Personal'
import Clientes from './pantallas/Clientes'
import Barra from './pantallas/Barra'
import Reservas from './pantallas/Reservas'
import CodigosQR from './pantallas/CodigosQR'
import MenuPublico from './pantallas/MenuPublico'
import CartaJuegos from './pantallas/CartaJuegos'
import ListaPublica from './pantallas/ListaPublica'
import Cocina from './pantallas/Cocina'
const ZonaJuegos = lazy(() => import('./componentes/juegos/ZonaJuegos'))
const cargandoJuegos = <p className="tenue centrado" style={{ padding: 40 }}>Cargando juegos…</p>
import Avisos from './pantallas/Avisos'
import Ayuda from './pantallas/Ayuda'
import Agenda from './pantallas/Agenda'
import MiDia from './pantallas/MiDia'
import CicloMenu from './pantallas/CicloMenu'
import { rangoDe } from './servicios/personal'
import { refrescar as refrescarNotificaciones } from './servicios/notificaciones'
import { useSondeo } from './servicios/barra'
import { lunesDe } from './servicios/personal'
import { hoy, sumarDias } from './utils/formato'

// Lo que se descarga al entrar para poder trabajar sin señal.
function esenciales(usuario) {
  const base = ['/negocios', '/cuentas', '/categorias']
  const l = lunesDe(hoy())
  const semana = n => `/turnos?negocio_id=${n}&desde=${l}&hasta=${sumarDias(l, 6)}`
  if (usuario.rol === 'admin') {
    const [d, h] = rangoDe('semana', hoy())
    return [...base, '/caja/turnos?cerrados=1&recientes=1', '/pedidos/por-pagar', '/nomina', '/inicio', '/avisos', '/estadisticas?periodo=mes', `/agenda?desde=${d}&hasta=${h}`, '/listas']
  }
  const n = usuario.negocio_id
  if (usuario.rol === 'mesero') return ['/negocios', ...rutasEsenciales(n), `/tareas?negocio_id=${n}&fecha=${hoy()}`]
  // Personal solo para la encargada de la discoteca (si no es, el servidor dice que no y no pasa nada).
  return [...base, ...rutasEsenciales(n), `/clientes?negocio_id=${n}`, `/proveedores?negocio_id=${n}`, `/insumos?negocio_id=${n}`, `/pedidos?negocio_id=${n}`,
    `/empleados?negocio_id=${n}`, semana(n), `/nomina?negocio_id=${n}`, `/tareas?negocio_id=${n}&fecha=${hoy()}`, `/compras?negocio_id=${n}&fecha=${hoy()}`]
}

export default function App() {
  const [usuario, setUsuario] = useState(sesion.usuario())
  const navegar = useNavigate()
  const ubicacion = useLocation()
  const publico = /^\/([mlkdc]|carta)\//.test(ubicacion.pathname)
  // Insignia de Pedidos: pedidos por QR sin confirmar y mesas llamando.
  const { datos: avisosBarra } = useSondeo(usuario?.negocio_id && !publico ? `/barra/resumen?negocio_id=${usuario.negocio_id}` : null, 15000)
  const nAvisos = (avisosBarra?.nuevos || 0) + (avisosBarra?.llamados || 0)

  useEffect(() => {
    // Al salir se vuelve al inicio: quien entre después arranca en su pantalla.
    const alCerrar = () => { setUsuario(null); navegar('/', { replace: true }) }
    window.addEventListener('sesion-cerrada', alCerrar)
    return () => window.removeEventListener('sesion-cerrada', alCerrar)
  }, [])

  useEffect(() => {
    if (!usuario || publico) return
    precargar(esenciales(usuario))
    sincronizar()
    refrescarNotificaciones()
  }, [usuario])

  // La carta QR de una mesa es pública: no pide iniciar sesión.
  if (/^\/carta\/[^/]+\/juegos/.test(ubicacion.pathname)) return <Suspense fallback={cargandoJuegos}><ZonaJuegos /></Suspense>
  if (publico) return <Routes><Route path="/m/:token" element={<MenuPublico />} /><Route path="/l/:token" element={<ListaPublica />} /><Route path="/k/:token" element={<Cocina />} /><Route path="/c/:token" element={<Cocina />} /><Route path="/d/:token" element={<MenuPublico />} /><Route path="/carta/:token" element={<MenuPublico />} /></Routes>
  if (!usuario) return <Login alEntrar={setUsuario} />
  const esAdmin = usuario.rol === 'admin'
  // El mesero tiene todo lo que no es plata: caja (sin cobrar), Pedidos,
  // Mi día, menú del día, agotados, reservas y la carta.
  if (usuario.rol === 'mesero') return (
    <div className="app">
      <main className="contenido">
        <Routes>
          <Route path="/" element={<Caja usuario={usuario} />} />
          <Route path="/caja" element={<Caja usuario={usuario} />} />
          <Route path="/caja/cuenta/:ref" element={<Cuenta />} />
          <Route path="/barra" element={<Barra />} />
          <Route path="/dia" element={<MiDia />} />
          <Route path="/menu-ciclo" element={<CicloMenu />} />
          <Route path="/menu" element={<MenuMesas usuario={usuario} />} />
          <Route path="/carta" element={<CartaJuegos usuario={usuario} />} />
          <Route path="/reservas" element={<Reservas />} />
          <Route path="/mas" element={<Mas usuario={usuario} />} />
          <Route path="/ayuda" element={<Ayuda />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <nav className="barra-nav">
        <NavLink to="/" end><Store size={22} /><span>Caja</span></NavLink>
        <NavLink to="/barra" className="con-insignia"><BellRing size={22} /><span>Pedidos</span>
          {nAvisos > 0 && <b className="insignia-nav">{nAvisos}</b>}</NavLink>
        <NavLink to="/dia"><ListChecks size={22} /><span>Mi día</span></NavLink>
        <NavLink to="/mas"><LayoutGrid size={22} /><span>Más</span></NavLink>
      </nav>
    </div>
  )

  return (
    <div className="app">
      <main className="contenido">
        <Routes>
          {/* El encargado entra directo a su caja */}
          <Route path="/" element={esAdmin ? <Inicio usuario={usuario} /> : <Caja usuario={usuario} />} />
          <Route path="/caja" element={<Caja usuario={usuario} />} />
          <Route path="/caja/cuenta/:ref" element={<Cuenta />} />
          {esAdmin && <Route path="/finanzas" element={<Finanzas />} />}
          {esAdmin && <Route path="/estadisticas" element={<Estadisticas />} />}
          <Route path="/menu" element={<MenuMesas usuario={usuario} />} />
          <Route path="/carta" element={<CartaJuegos usuario={usuario} />} />
          {esAdmin && <Route path="/usuarios" element={<Usuarios />} />}
          {esAdmin && <Route path="/agenda" element={<Agenda />} />}
          <Route path="/dia" element={<MiDia />} />
          <Route path="/menu-ciclo" element={<CicloMenu />} />
          <Route path="/personal" element={<Personal />} />
          <Route path="/mas" element={<Mas usuario={usuario} />} />
          <Route path="/proveedores" element={<Inventario />} />
          <Route path="/proveedores/:id/pedido" element={<PedidoNuevo />} />
          <Route path="/inventario/conteo" element={<Conteo />} />
          <Route path="/reservas" element={<Reservas />} />
          <Route path="/barra" element={<Barra />} />
          <Route path="/clientes" element={<Clientes />} />
          <Route path="/avisos" element={<Avisos />} />
          <Route path="/ayuda" element={<Ayuda />} />
          {esAdmin && <Route path="/menu/qr" element={<CodigosQR />} />}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <nav className="barra-nav">
        {esAdmin && <NavLink to="/" end><Home size={22} /><span>Inicio</span></NavLink>}
        <NavLink to={esAdmin ? '/caja' : '/'} end={!esAdmin}><Store size={22} /><span>Caja</span></NavLink>
        {esAdmin && <NavLink to="/estadisticas"><ChartColumn size={22} /><span>Estadísticas</span></NavLink>}
        {esAdmin && <NavLink to="/finanzas"><Wallet size={22} /><span>Finanzas</span></NavLink>}
        {!esAdmin && (
          <NavLink to="/barra" className="con-insignia"><BellRing size={22} /><span>Pedidos</span>
            {nAvisos > 0 && <b className="insignia-nav">{nAvisos}</b>}</NavLink>
        )}
        {!esAdmin && <NavLink to="/dia"><ListChecks size={22} /><span>Mi día</span></NavLink>}
        {!esAdmin && <NavLink to="/proveedores"><Truck size={22} /><span>Inventario</span></NavLink>}
        <NavLink to="/mas"><LayoutGrid size={22} /><span>Más</span></NavLink>
      </nav>
    </div>
  )
}
