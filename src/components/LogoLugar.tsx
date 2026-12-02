import { useState, type ChangeEvent } from 'react'
import type { Lugar } from './LugarTrabajo'
import { useLogoLugar } from '../hooks/useLogoLugar'
import { aPng } from '../utils/imagen'
import { guardarLogo } from '../utils/logo'
import { nombreLugar } from '../utils/lugar'

const MAX_MB = 5

/** Logo del lugar en los informes: automático, o uno propio si el usuario lo prefiere. */
export default function LogoLugar({ idUsuario, lugar }: { idUsuario: string; lugar: Lugar }) {
  const [revision, setRevision] = useState(0)
  const logo = useLogoLugar(idUsuario, lugar, revision)
  const [error, setError] = useState<string | null>(null)

  async function alSubir(e: ChangeEvent<HTMLInputElement>) {
    const archivo = e.target.files?.[0]
    e.target.value = ''
    if (!archivo) return
    if (!/^image\/(png|jpeg|webp|gif|bmp|svg\+xml)$/.test(archivo.type)) {
      setError('El logo debe ser una imagen PNG, JPG, WEBP o SVG.')
      return
    }
    if (archivo.size > MAX_MB * 1024 * 1024) {
      setError(`La imagen supera los ${MAX_MB} MB.`)
      return
    }
    try {
      const imagen = await aPng(archivo, 400)
      if (!guardarLogo(idUsuario, lugar, imagen)) {
        setError('El navegador no tiene espacio para guardar el logo. Prueba con una imagen más pequeña.')
        return
      }
      setError(null)
      setRevision((n) => n + 1)
    } catch {
      setError('No pudimos leer la imagen. Prueba con otro archivo.')
    }
  }

  function usarAutomatico() {
    guardarLogo(idUsuario, lugar, null)
    setRevision((n) => n + 1)
  }

  const etiqueta =
    logo === undefined
      ? 'Cargando…'
      : logo?.origen === 'propio'
        ? 'Logo subido por ti'
        : logo?.origen === 'red'
          ? `Automático · ${logo.red}`
          : 'Automático · Iniciales del lugar'

  const detalle =
    lugar.tipo === 'centro'
      ? [lugar.centro.tipo, lugar.centro.comuna].filter(Boolean).join(' · ')
      : `Consulta particular · ${lugar.region}`

  return (
    <section className="registro-tarjeta logo-lugar">
      <h2 className="perfil-subtitulo">Encabezado de tus informes</h2>
      <p className="firma-bajada">Así se verá el encabezado. El logo se agrega automáticamente.</p>
      {error && (
        <p className="campo-error" role="alert">
          {error}
        </p>
      )}

      {/* Vista previa sobre "papel" blanco, como en el informe impreso. */}
      <div className="logo-lugar-papel">
        <div className="logo-lugar-imagen">
          {logo ? (
            <img src={logo.imagen.dataUrl} alt={`Logo de ${nombreLugar(lugar)}`} />
          ) : (
            <span className="logo-lugar-cargando" aria-label="Cargando logo" />
          )}
        </div>
        <div className="logo-lugar-texto">
          <strong>{nombreLugar(lugar)}</strong>
          <span>{detalle}</span>
        </div>
      </div>

      <div className="logo-lugar-fila">
        <span className={`logo-lugar-etiqueta ${logo?.origen === 'propio' ? 'propio' : ''}`}>{etiqueta}</span>
        <div className="logo-lugar-acciones">
          <label className="boton-volver logo-lugar-subir">
            {logo?.origen === 'propio' ? 'Cambiar logo' : 'Usar otro logo'}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              className="sr-only"
              onChange={alSubir}
            />
          </label>
          {logo?.origen === 'propio' && (
            <button type="button" className="editar" onClick={usarAutomatico}>
              Volver al automático
            </button>
          )}
        </div>
      </div>
    </section>
  )
}
