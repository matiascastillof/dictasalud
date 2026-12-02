import '../css/Consulta.css'
import { useAreaPrivada } from '../hooks/useAreaPrivada'
import LugarTrabajo, { type Lugar as LugarElegido } from '../components/LugarTrabajo'
import LogoLugar from '../components/LogoLugar'

const claveLugar = (l: LugarElegido) => (l.tipo === 'centro' ? l.centro.id : `${l.region}:${l.nombre}`)

export default function Lugar() {
  const { perfil, lugar, elegirLugar } = useAreaPrivada()

  return (
    <div className="privada-pagina lugar-pagina">
      <header className="privada-cabecera">
        <h1>Lugar de trabajo</h1>
        <p>Dónde estás atendiendo hoy. Se recuerda en este navegador para tus próximas consultas.</p>
      </header>

      <section className="registro-tarjeta">
        <LugarTrabajo
          regionInicial={perfil.region}
          comunaInicial={perfil.comuna}
          valor={lugar}
          alCambiar={elegirLugar}
        />
      </section>

      {lugar && <LogoLugar key={claveLugar(lugar)} idUsuario={perfil.id} lugar={lugar} />}
    </div>
  )
}
