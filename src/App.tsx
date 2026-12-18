import { lazy, Suspense } from 'react'
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import Navbar from './components/Navbar.tsx'
import GuardiaSesion from './components/GuardiaSesion.tsx'
import Inicio from './page/Inicio.tsx'
import { RECUPERAR_CONTRASENA } from './config.ts'

// Cada página se descarga solo cuando se visita, para que la app cargue más rápido.
const Register = lazy(() => import('./page/Register.tsx'))
const Login = lazy(() => import('./page/Login.tsx'))
const Confirmar = lazy(() => import('./page/Confirmar.tsx'))
const Recuperar = lazy(() => import('./page/Recuperar.tsx'))
const Restablecer = lazy(() => import('./page/Restablecer.tsx'))
const AreaPrivada = lazy(() => import('./components/AreaPrivada.tsx'))
const Perfil = lazy(() => import('./page/Perfil.tsx'))
const Transcribir = lazy(() => import('./page/Transcribir.tsx'))
const Historial = lazy(() => import('./page/Historial.tsx'))
const Consulta = lazy(() => import('./page/Consulta.tsx'))
const Lugar = lazy(() => import('./page/Lugar.tsx'))
const Admin = lazy(() => import('./page/Admin.tsx'))
const Terminos = lazy(() => import('./page/Legal.tsx').then((m) => ({ default: m.Terminos })))
const Privacidad = lazy(() => import('./page/Legal.tsx').then((m) => ({ default: m.Privacidad })))

/** Lleva la antigua /perfil (enlaces de correos ya enviados) a /app/perfil. */
function RedirigirPerfil() {
  // No se reenvía el hash: podría llevar tokens o datos de sesión.
  const { search } = useLocation()
  return <Navigate to={{ pathname: '/app/perfil', search }} replace />
}

function App() {
  return (
    <Router>
      <Navbar />
      <GuardiaSesion />
      <Suspense fallback={null}>
        <Routes>
          <Route path="/" element={<Inicio />} />
          <Route path="/registro" element={<Register />} />
          <Route path="/login" element={<Login />} />
          <Route path="/confirmar" element={<Confirmar />} />
          {RECUPERAR_CONTRASENA && <Route path="/recuperar" element={<Recuperar />} />}
          {RECUPERAR_CONTRASENA && <Route path="/restablecer" element={<Restablecer />} />}

          {/* Solo usuarios registrados */}
          <Route path="/app" element={<AreaPrivada />}>
            <Route index element={<Navigate to="transcribir" replace />} />
            <Route path="transcribir" element={<Transcribir />} />
            <Route path="consulta" element={<Consulta />} />
            <Route path="historial" element={<Historial />} />
            <Route path="perfil" element={<Perfil />} />
            <Route path="lugar" element={<Lugar />} />
          </Route>
          <Route path="/perfil" element={<RedirigirPerfil />} />
          {/* Solo la cuenta de administración (la API lo verifica) */}
          <Route path="/admin" element={<Admin />} />
          <Route path="/terminos" element={<Terminos />} />
          <Route path="/privacidad" element={<Privacidad />} />

          <Route path="*" element={<Inicio />} />
        </Routes>
      </Suspense>
    </Router>
  )
}

export default App
