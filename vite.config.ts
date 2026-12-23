import { quizApi } from './quiz-results.mjs'
import { defineConfig, loadEnv, type PreviewServer, type ViteDevServer } from 'vite'
import react from '@vitejs/plugin-react'
import { transcriptionApi } from './library.mjs'

function installApi(server: ViteDevServer | PreviewServer) {
  const env = loadEnv(server.config.mode, server.config.root, 'VANARANA_')
  server.middlewares.use(quizApi(env.VANARANA_QUIZ_DIR, server.httpServer))
  server.middlewares.use(transcriptionApi({ server: server.httpServer, directory: env.VANARANA_DATA_DIR }))
}

export default defineConfig({
  server: {
    allowedHosts: ['magent1.ljh.me'],
    // Apply code changes on manual refresh. Chart and queue sync use separate WebSockets.
    hmr: false,
  },
  // Keep the WASM binary next to the module that resolves it via import.meta.url.
  optimizeDeps: { exclude: ['signalsmith-stretch-js'] },
  plugins: [react(), { name: 'transcriptions', configureServer: installApi, configurePreviewServer: installApi }],
})
