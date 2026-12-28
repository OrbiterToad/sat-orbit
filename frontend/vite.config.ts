import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import cesium from 'vite-plugin-cesium'
import { guidePages } from './guidePlugin'

// Lets the page paint and wake the API while the large Cesium bundle downloads.
function fastFirstLoad(api: string): Plugin {
  return {
    name: 'sat-orbit-fast-first-load',
    transformIndexHtml: {
      order: 'post',
      handler: (html) => html
        .replace('__SAT_ORBIT_API__', JSON.stringify(api))
        // Deferred scripts still run in order, before the app's module script.
        .replace(/<script src="([^"]*\/cesium\/Cesium\.js)"><\/script>/, '<script defer src="$1"></script>'),
    },
  }
}

export default defineConfig(({ mode }) => {
  const api = loadEnv(mode, process.cwd(), 'VITE_').VITE_API_BASE_URL || '/api'
  return { plugins: [react(), cesium(), fastFirstLoad(api), guidePages()], server: { proxy: { '/api': 'http://localhost:8000' } } }
})
