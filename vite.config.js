import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // En desarrollo, /api se envía al servidor de la API (carpeta server/).
    proxy: {
      '/api': process.env.API_PROXY ?? 'http://localhost:3001',
    },
  },
})
