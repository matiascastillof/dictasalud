import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import '../css/Register.css'
import '../css/Login.css'
import ConfirmarCodigo from '../components/ConfirmarCodigo'

/** Página para confirmar la cuenta con el código del correo (/confirmar?correo=...). */
export default function Confirmar() {
  const navigate = useNavigate()
  const [correo] = useState(() => (new URLSearchParams(window.location.search).get('correo') ?? '').trim().toLowerCase())

  return (
    <div className="registro">
      <main className="registro-contenedor">
        {correo ? (
          <ConfirmarCodigo
            correo={correo}
            titulo="Confirma tu cuenta"
            alConfirmar={({ requiereInicioSesion }) =>
              navigate(
                requiereInicioSesion
                  ? `/login?motivo=confirmada&correo=${encodeURIComponent(correo)}`
                  : '/app/perfil?bienvenida=1',
                { replace: true },
              )
            }
          />
        ) : (
          <div className="registro-tarjeta">
            <h1 className="login-titulo">Falta tu correo</h1>
            <p className="slide-bajada">Inicia sesión con tu correo y contraseña para confirmar tu cuenta.</p>
            <Link className="boton-registro login-boton" to="/login">
              Ir a iniciar sesión
            </Link>
          </div>
        )}
      </main>
    </div>
  )
}
