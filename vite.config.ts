import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { holoSim } from './sim-server'

export default defineConfig(({ command, isPreview }) => ({
  // GitHub Pages serves the site from /workshop-01/ (and `npm run preview` mimics it); local dev stays at /
  base: command === 'build' || isPreview ? '/workshop-01/' : '/',
  plugins: [react(), holoSim()],
  server: { port: 5173 },
  // pre-bundle the 3D libraries up front so the dev server never mixes two copies of React
  optimizeDeps: { include: ['three', '@react-three/fiber', '@react-three/drei'] },
  resolve: { dedupe: ['react', 'react-dom', 'three'] },
  // the hand-tracker worker is an ES module (it loads MediaPipe with a dynamic import)
  worker: { format: 'es' },
  build: {
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three/')) return 'three-core'
          if (id.includes('node_modules/@react-three/') || id.includes('node_modules/three-stdlib/')) return 'three-r3f'
          if (id.includes('node_modules/gsap/')) return 'gsap'
          if (id.includes('node_modules/avr8js/')) return 'avr8js'
        },
      },
    },
  },
}))
