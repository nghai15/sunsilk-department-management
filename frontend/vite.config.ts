import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const backendUrl = env.VITE_SUPABASE_URL || 'http://127.0.0.1:54321'

  return {
    optimizeDeps: {
      include: ['ol/Map.js', 'ol/Overlay.js', 'ol/View.js', 'ol/interaction/defaults.js',
        'ol/layer/Tile.js', 'ol/extent.js', 'ol/proj.js', 'ol/source/OSM.js'],
    },
    server: {
      host: '0.0.0.0',
      proxy: {
        '/supabase': {
          target: backendUrl,
          changeOrigin: true,
          ws: true,
          rewrite: path => path.replace(/^\/supabase/, ''),
        },
      },
    },
    plugins: [react(), tailwindcss()],
  }
})
