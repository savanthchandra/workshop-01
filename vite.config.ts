import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { holoSim } from './sim-server'

export default defineConfig({ plugins: [react(), holoSim()], server: { port: 5173 } })
