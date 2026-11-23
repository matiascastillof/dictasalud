import '../css/Consulta.css'
import { useAreaPrivada } from '../hooks/useAreaPrivada'
import LugarTrabajo from '../components/LugarTrabajo'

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
    </div>
  )
}
