import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // En desarrollo, /api se envía al servidor de la API (carpeta server/).
    // Por defecto usa la API publicada. Para una API local: API_PROXY=http://localhost:3001
    proxy: {
      '/api': {
        target: process.env.API_PROXY ?? 'https://dictasalud.com',
        changeOrigin: true,
      },
    },
  },
})
