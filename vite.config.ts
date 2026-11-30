import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { holoSim } from './sim-server'

export default defineConfig({
  plugins: [react(), holoSim()],
  server: { port: 5173 },
  // pre-bundle the 3D libraries up front so the dev server never mixes two copies of React
  optimizeDeps: { include: ['three', '@react-three/fiber', '@react-three/drei'] },
  resolve: { dedupe: ['react', 'react-dom', 'three'] },
})
