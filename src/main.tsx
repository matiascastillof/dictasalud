import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './lib/amplify'
import './index.css'
import App from './App.tsx'

// Tras publicar una versión nueva, una pestaña abierta puede pedir archivos de la versión anterior que
// ya no existen y la página quedaría en blanco. En ese caso se recarga una vez para tomar la nueva.
const CLAVE_RECARGA = 'dictamed-recarga-version'
window.addEventListener('vite:preloadError', (e) => {
  const ultima = Number(sessionStorage.getItem(CLAVE_RECARGA) ?? 0)
  if (Date.now() - ultima < 30_000) return // ya se recargó hace poco: no entrar en un ciclo
  e.preventDefault()
  sessionStorage.setItem(CLAVE_RECARGA, String(Date.now()))
  window.location.reload()
})

const raiz = document.getElementById('root')
if (!raiz) throw new Error('No se encontró el elemento #root en index.html')

createRoot(raiz).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
