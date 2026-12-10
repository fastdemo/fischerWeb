import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Stockfish 19 Lite single-threaded runs in a plain Web Worker over
  // postMessage (no SharedArrayBuffer / COOP / COEP required).
  worker: {
    format: 'es',
  },
  server: {
    headers: {
      'X-Content-Type-Options': 'nosniff',
    },
  },
  preview: {
    headers: {
      'X-Content-Type-Options': 'nosniff',
    },
  },
})
